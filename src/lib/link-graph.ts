// The Connections graph (decision 213): the programme's records as dots and the links between
// them as lines. Pure functions, no database and no browser: rows in, a laid-out graph out, so
// the server draws the same picture for the same records every time.
import type { Lang } from '../i18n';
import { titleParts } from './link-search';

export const NODE_KINDS = ['reform', 'workstream', 'deliverable', 'activity', 'milestone', 'evidence', 'risk', 'decision', 'institution', 'indicator'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
export const LINK_KINDS = ['chain', 'supports', 'threatens', 'decided', 'owns', 'measures', 'waits'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
/** Kinds that belong to no single reform: they stay on a reform's graph when linked into it. */
const CROSS_KINDS: readonly NodeKind[] = ['evidence', 'risk', 'decision', 'institution', 'indicator'];
/** Kinds a person can switch off. Reforms always show: they hold the picture together. */
export const OPTIONAL_KINDS = NODE_KINDS.filter((k) => k !== 'reform');
/** Indicators start switched off, and only programme staff can read them. */
export const DEFAULT_KINDS: readonly NodeKind[] = NODE_KINDS.filter((k) => k !== 'indicator');

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === 'string' && (NODE_KINDS as readonly string[]).includes(value);
}
export const nodeKey = (kind: string, id: string): string => `${kind}:${id}`;

/** What the one query returns (src/lib/link-graph-sql.ts). */
export type GraphRows = {
  reforms: { reform_id: string; name_en: string; name_fr: string | null }[];
  items: {
    object_type: 'workstream' | 'deliverable' | 'activity' | 'milestone';
    object_id: string;
    name: string;
    status: string;
    reform_id: string | null;
    parent_type: string | null;
    parent_id: string | null;
    owner_institution: string | null;
    is_sample: boolean;
  }[];
  evidence: { evidence_id: string; title: string; validation_status: string; link_count: number }[];
  risks: { risk_id: string; description: string; status: string; link_count: number; beyond_reform: number }[];
  decisions: { decision_id: string; summary: string; status: string; link_count: number; beyond_reform: number }[];
  indicators: { indicator_code: string; name_en: string; name_fr: string | null }[];
  links: { kind: 'supports' | 'threatens' | 'decided' | 'measures' | 'waits'; from_type: string; from_id: string; to_type: string; to_id: string }[];
  stages: { stage_record_id: string; reform_id: string; label_en: string; label_fr: string }[];
};

export type GraphNode = {
  /** kind:id, the node's name in page addresses (?item=, ?near=). */
  key: string;
  kind: NodeKind;
  /** The record's ID, or an institution's name exactly as written. */
  id: string;
  name: string;
  status: string | null;
  /** The reform it sits under. Null for programme-wide milestones and for kinds that cross reforms. */
  reformId: string | null;
  /** The key of the record it sits under in the delivery chain. */
  parent: string | null;
  /** Items only: the institution that owns it, its own or the one it inherits from up the chain. */
  owner: string | null;
  /** Evidence that is not validated, whether it waits for review or was rejected (drawn hollow). */
  pending: boolean;
  sample: boolean;
  /** Evidence, risks, decisions: how many links the record has in the database, shown or not. */
  linkCount: number;
  /** Risks and decisions: how many of those links point at something other than a reform. */
  beyondReform: number;
  /** A deliverable standing in for this many activities and milestones on a crowded graph. */
  folded: number;
};
export type GraphLink = {
  from: string;
  to: string;
  kind: LinkKind;
  /** Names of the pathway stages the link was recorded against (drawn as a link to the reform). */
  stages: string[];
};
export type Graph = { nodes: GraphNode[]; links: GraphLink[] };

const blankNode = { status: null, reformId: null, parent: null, owner: null, pending: false, sample: false, linkCount: 0, beyondReform: 0, folded: 0 };

/** Rows in, dots and lines out. A link whose other end the person may not read is left out. */
export function buildGraph(rows: GraphRows, lang: Lang): Graph {
  const nodes = new Map<string, GraphNode>();
  const add = (kind: NodeKind, id: string, name: string, extra: Partial<GraphNode> = {}): string => {
    const key = nodeKey(kind, id);
    nodes.set(key, { ...blankNode, key, kind, id, name, ...extra });
    return key;
  };
  const inLang = (en: string, fr: string | null) => (lang === 'fr' && fr ? fr : en);

  for (const r of rows.reforms) add('reform', r.reform_id, inLang(r.name_en, r.name_fr), { reformId: r.reform_id });
  const itemKeys: string[] = [];
  for (const i of rows.items) {
    itemKeys.push(nodeKey(i.object_type, i.object_id));
    add(i.object_type, i.object_id, i.name, {
      status: i.status,
      reformId: i.reform_id,
      parent: i.parent_type && i.parent_id ? nodeKey(i.parent_type, i.parent_id) : null,
      owner: i.owner_institution,
      sample: i.is_sample,
    });
  }
  for (const e of rows.evidence) add('evidence', e.evidence_id, e.title, { status: e.validation_status, pending: e.validation_status !== 'validated', linkCount: e.link_count });
  for (const r of rows.risks) add('risk', r.risk_id, r.description, { status: r.status, linkCount: r.link_count, beyondReform: r.beyond_reform });
  for (const d of rows.decisions) add('decision', d.decision_id, d.summary, { status: d.status, linkCount: d.link_count, beyondReform: d.beyond_reform });
  for (const i of rows.indicators) add('indicator', i.indicator_code, inLang(i.name_en, i.name_fr));

  const links: GraphLink[] = [];
  const byId = new Map<string, GraphLink>();
  const link = (from: string, to: string, kind: LinkKind, stage: string | null = null) => {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const id = `${kind}|${from}|${to}`;
    let known = byId.get(id);
    if (!known) {
      known = { from, to, kind, stages: [] };
      byId.set(id, known);
      links.push(known);
    }
    if (stage && !known.stages.includes(stage)) known.stages.push(stage);
  };

  // The delivery chain, and the owner each item has: its own, or the nearest one above it.
  const items = itemKeys.map((key) => nodes.get(key)!);
  for (const n of items) if (n.parent) link(n.parent, n.key, 'chain');
  const own = new Map(items.map((n) => [n.key, n.owner]));
  for (const n of items) {
    let at: GraphNode | undefined = n;
    const walked = new Set<string>();
    while (at && !own.get(at.key) && at.parent && !walked.has(at.key)) {
      walked.add(at.key);
      at = nodes.get(at.parent);
    }
    n.owner = (at && own.get(at.key)) || null;
  }
  // One dot per institution name as written. Two spellings stay two dots: never merged by guessing.
  for (const [key, name] of own) {
    if (!name) continue;
    if (!nodes.has(nodeKey('institution', name))) add('institution', name, name);
    link(nodeKey('institution', name), key, 'owns');
  }

  // A link recorded against a pathway stage is drawn to that stage's reform.
  const stages = new Map(rows.stages.map((s) => [s.stage_record_id, s]));
  const end = (type: string, id: string): { key: string; stage: string | null } => {
    if (type !== 'reform_stage') return { key: nodeKey(type, id), stage: null };
    const s = stages.get(id);
    return s ? { key: nodeKey('reform', s.reform_id), stage: inLang(s.label_en, s.label_fr) } : { key: '', stage: null };
  };
  for (const l of rows.links) {
    const from = end(l.from_type, l.from_id);
    const to = end(l.to_type, l.to_id);
    link(from.key, to.key, l.kind, to.stage ?? from.stage);
  }
  return { nodes: [...nodes.values()], links };
}

function within(links: GraphLink[], nodes: GraphNode[]): GraphLink[] {
  const keys = new Set(nodes.map((n) => n.key));
  return links.filter((l) => keys.has(l.from) && keys.has(l.to));
}

/** Every node's neighbours, whichever way the link points. */
export function neighbours(graph: Graph): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>(graph.nodes.map((n) => [n.key, new Set<string>()]));
  for (const l of graph.links) {
    map.get(l.from)?.add(l.to);
    map.get(l.to)?.add(l.from);
  }
  return map;
}

export type GraphFilter = { reform: string | null; kinds: ReadonlySet<NodeKind> };

/** The record types a person ticked, and one reform with whatever is linked into it. */
export function filterGraph(graph: Graph, filter: GraphFilter): Graph {
  let nodes = graph.nodes.filter((n) => n.kind === 'reform' || filter.kinds.has(n.kind));
  let links = within(graph.links, nodes);
  if (filter.reform) {
    const inside = new Set(nodes.filter((n) => n.reformId === filter.reform).map((n) => n.key));
    const touching = new Set<string>();
    for (const l of links) {
      if (inside.has(l.from)) touching.add(l.to);
      if (inside.has(l.to)) touching.add(l.from);
    }
    nodes = nodes.filter((n) => inside.has(n.key) || (CROSS_KINDS.includes(n.kind) && touching.has(n.key)));
    links = within(links, nodes);
  }
  return { nodes, links };
}

export const NEAR_LINKS = 2;

/** One record and everything within two links of it. Null when the record is not on the graph. */
export function nearTo(graph: Graph, key: string, depth = NEAR_LINKS): Graph | null {
  if (!graph.nodes.some((n) => n.key === key)) return null;
  const next = neighbours(graph);
  const keep = new Set([key]);
  let edge = [key];
  for (let step = 0; step < depth; step += 1) {
    const found: string[] = [];
    for (const at of edge) {
      for (const other of next.get(at) ?? []) {
        if (!keep.has(other)) {
          keep.add(other);
          found.push(other);
        }
      }
    }
    edge = found;
  }
  const nodes = graph.nodes.filter((n) => keep.has(n.key));
  return { nodes, links: within(graph.links, nodes) };
}

/**
 * The most dots one drawing holds. It comes from the page's weight on Slow 3G, 150 KB in all, of
 * which the shell, the stylesheet and a full page of the table take about 115 KB: a dot with its
 * lines and its label is about 0.4 KB. A graph with more is thinned in two steps (foldLeaves, then
 * capGraph). The table under the graph always lists everything.
 */
export const MAX_DOTS = 80;

/**
 * Step one for a crowded graph (more than 80 dots): each deliverable's activities and milestones
 * fold into the deliverable, which then carries their count and their links. The record named by `keep` (the one whose panel is
 * open, or the centre of "near this") is never folded away.
 */
export function foldLeaves(graph: Graph, above = MAX_DOTS, keep: string | null = null): Graph {
  if (graph.nodes.length <= above) return graph;
  const byKey = new Map(graph.nodes.map((n) => [n.key, n]));
  const into = new Map<string, string>();
  for (const n of graph.nodes) {
    if (n.key !== keep && (n.kind === 'activity' || n.kind === 'milestone') && n.parent && byKey.get(n.parent)?.kind === 'deliverable') into.set(n.key, n.parent);
  }
  const counts = new Map<string, number>();
  for (const parent of into.values()) counts.set(parent, (counts.get(parent) ?? 0) + 1);
  const nodes = graph.nodes.filter((n) => !into.has(n.key)).map((n) => (counts.has(n.key) ? { ...n, folded: counts.get(n.key)! } : n));
  const links: GraphLink[] = [];
  const seen = new Map<string, GraphLink>();
  for (const l of graph.links) {
    const from = into.get(l.from) ?? l.from;
    const to = into.get(l.to) ?? l.to;
    if (from === to) continue;
    const id = `${l.kind}|${from}|${to}`;
    const known = seen.get(id);
    if (known) {
      for (const s of l.stages) if (!known.stages.includes(s)) known.stages.push(s);
    } else {
      const copy = { ...l, from, to, stages: [...l.stages] };
      seen.set(id, copy);
      links.push(copy);
    }
  }
  return { nodes, links };
}

/**
 * Step two, if folding was not enough: past 80 dots it keeps `keep` (the record that must show: the
 * open one, or the centre of "near this"), then the reforms, then the records named in `first` (in
 * the Gaps view, the records with a gap), then the records with the most links, and drops the rest
 * with their lines. `keep` has a place of its own: there can be more records in `first` than the
 * drawing holds. Ties go by key, so the choice never changes.
 */
export function capGraph(graph: Graph, max = MAX_DOTS, first: ReadonlySet<string> = new Set(), keep: string | null = null): Graph {
  if (graph.nodes.length <= max) return graph;
  const next = neighbours(graph);
  const rank = (n: GraphNode) => (n.key === keep ? 0 : n.kind === 'reform' ? 1 : first.has(n.key) ? 2 : 3);
  const degree = (n: GraphNode) => next.get(n.key)?.size ?? 0;
  const kept = new Set(
    [...graph.nodes]
      .sort((a, b) => rank(a) - rank(b) || degree(b) - degree(a) || (a.key < b.key ? -1 : 1))
      .slice(0, max)
      .map((n) => n.key),
  );
  const nodes = graph.nodes.filter((n) => kept.has(n.key));
  return { nodes, links: within(graph.links, nodes) };
}

// ---- Layout ------------------------------------------------------------------------------------

export type PlacedNode = GraphNode & { x: number; y: number; r: number; degree: number };
export type PlacedLink = GraphLink & { a: number; b: number };
export type PlacedGraph = { nodes: PlacedNode[]; links: PlacedLink[]; width: number; height: number; pad: number };

/** The drawing's size in SVG units. The margin is the room the drawing has to follow the pointer. */
export const FRAME = { width: 1200, height: 720, pad: 90 } as const;

const BASE_RADIUS: Record<NodeKind, number> = { reform: 15, workstream: 8, deliverable: 6.5, activity: 4.5, milestone: 5.5, evidence: 5.5, risk: 5.5, decision: 5.5, institution: 6.5, indicator: 4.5 };
const SPRING: Record<LinkKind, number> = { chain: 55, owns: 80, supports: 90, threatens: 90, decided: 90, measures: 90, waits: 70 };

/** FNV-1a: a number from a record's key, so its starting place never changes. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
/** mulberry32: a small seeded random number generator. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Places every dot. A small force layout: dots push each other apart, links pull their ends
 * together, and each dot leans towards its reform. Reforms are pinned apart first, so each keeps
 * its own region. It runs a fixed number of steps from starting places taken from the record IDs,
 * so the same records always land in the same places (no Math.random, no clock).
 */
export function layoutGraph(graph: Graph, frame: { width: number; height: number; pad: number } = FRAME): PlacedGraph {
  const nodes = [...graph.nodes].sort((p, q) => (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));
  const index = new Map(nodes.map((n, i) => [n.key, i]));
  const links = graph.links
    .map((l) => ({ ...l, a: index.get(l.from) ?? -1, b: index.get(l.to) ?? -1 }))
    .filter((l) => l.a >= 0 && l.b >= 0)
    .sort((p, q) => p.a - q.a || p.b - q.b || (p.kind < q.kind ? -1 : p.kind > q.kind ? 1 : 0));
  const n = nodes.length;
  const degree = new Array<number>(n).fill(0);
  for (const l of links) {
    degree[l.a]! += 1;
    degree[l.b]! += 1;
  }

  // Reforms sit on a ring around the centre; programme-wide milestones lean to a place below it.
  const SPREAD = 230;
  const reforms = nodes.filter((node) => node.kind === 'reform').map((node) => node.id);
  const anchors = new Map<string, { x: number; y: number }>();
  reforms.forEach((id, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / reforms.length;
    anchors.set(id, reforms.length === 1 ? { x: 0, y: 0 } : { x: Math.cos(angle) * SPREAD, y: Math.sin(angle) * SPREAD });
  });
  const centre = { x: 0, y: 0 };
  const programme = { x: 0, y: SPREAD * 1.7 };
  const home = nodes.map((node) => {
    if (node.reformId && anchors.has(node.reformId)) return anchors.get(node.reformId)!;
    return node.kind === 'milestone' ? programme : centre;
  });
  const pinned = nodes.map((node) => node.kind === 'reform');
  const x = new Array<number>(n);
  const y = new Array<number>(n);
  nodes.forEach((node, i) => {
    const random = seeded(hash(node.key));
    x[i] = home[i]!.x + (pinned[i] ? 0 : (random() - 0.5) * 240);
    y[i] = home[i]!.y + (pinned[i] ? 0 : (random() - 0.5) * 240);
  });

  const steps = n > 400 ? 150 : 300;
  const fx = new Array<number>(n);
  const fy = new Array<number>(n);
  for (let step = 0; step < steps; step += 1) {
    fx.fill(0);
    fy.fill(0);
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = x[i]! - x[j]!;
        const dy = y[i]! - y[j]!;
        const d2 = dx * dx + dy * dy + 0.01;
        const d = Math.sqrt(d2);
        const nearReform = nodes[i]!.kind === 'reform' || nodes[j]!.kind === 'reform';
        const minSep = nearReform ? 66 : 44;
        const push = 1800 / d2 + (d < minSep ? (minSep - d) * (nearReform ? 0.85 : 0.45) : 0);
        fx[i]! += (dx / d) * push;
        fy[i]! += (dy / d) * push;
        fx[j]! -= (dx / d) * push;
        fy[j]! -= (dy / d) * push;
      }
    }
    for (const l of links) {
      const dx = x[l.b]! - x[l.a]!;
      const dy = y[l.b]! - y[l.a]!;
      const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const pull = (d - SPRING[l.kind]) * 0.05;
      fx[l.a]! += (dx / d) * pull;
      fy[l.a]! += (dy / d) * pull;
      fx[l.b]! -= (dx / d) * pull;
      fy[l.b]! -= (dy / d) * pull;
    }
    const heat = 24 * (1 - step / steps) + 0.5;
    for (let i = 0; i < n; i += 1) {
      if (pinned[i]) continue;
      const lean = nodes[i]!.reformId ? 0.02 : 0.008;
      const mx = fx[i]! + (home[i]!.x - x[i]!) * lean;
      const my = fy[i]! + (home[i]!.y - y[i]!) * lean;
      const size = Math.sqrt(mx * mx + my * my) + 0.01;
      const move = Math.min(size, heat);
      x[i]! += (mx / size) * move;
      y[i]! += (my / size) * move;
    }
  }

  // Fit the drawing inside the frame's margin.
  const minX = Math.min(...x, 0);
  const maxX = Math.max(...x, 0);
  const minY = Math.min(...y, 0);
  const maxY = Math.max(...y, 0);
  const fit = (value: number, min: number, max: number, size: number) =>
    max - min < 1 ? size / 2 : frame.pad + ((value - min) / (max - min)) * (size - 2 * frame.pad);
  const round = (value: number) => Math.round(value * 10) / 10;
  const placed: PlacedNode[] = nodes.map((node, i) => ({
    ...node,
    x: round(fit(x[i]!, minX, maxX, frame.width)),
    y: round(fit(y[i]!, minY, maxY, frame.height)),
    r: round(BASE_RADIUS[node.kind] + Math.min(5, Math.sqrt(degree[i]!))),
    degree: degree[i]!,
  }));
  return { nodes: placed, links, width: frame.width, height: frame.height, pad: frame.pad };
}

/** Where "Open the record" goes. Null for kinds with no page of their own that everyone may open. */
export function recordHref(node: Pick<GraphNode, 'kind' | 'id'>): string | null {
  const id = encodeURIComponent(node.id);
  switch (node.kind) {
    case 'workstream':
    case 'deliverable':
    case 'activity':
    case 'milestone':
      return `/items/${node.kind}/${id}`;
    case 'reform':
      return `/pathway?reform=${id}`;
    case 'risk':
      return `/risks?risk=${id}`;
    case 'decision':
      return `/governance?decision=${id}`;
    case 'indicator':
      return `/merl?indicator=${id}`;
    default:
      return null;
  }
}

/** A dot's full name: its tooltip, what a screen reader says, and what search looks in. */
export function nodeTitle(node: Pick<GraphNode, 'kind' | 'id' | 'name'>): string {
  return node.kind === 'institution' ? node.name : `${node.id}: ${node.name}`;
}

/** A text cut to `max` characters, ending in an ellipsis when something was cut. */
export function shorten(text: string, max: number): string {
  return titleParts(text, max).title;
}

const LABEL_MAX = 24;
/** The short text beside a dot: the record's ID, or the start of an institution's name. */
export function nodeLabel(node: Pick<GraphNode, 'id'>): string {
  return shorten(node.id, LABEL_MAX);
}
