// Decision statuses (decision 175): the six a decision can have, in the order people read them,
// and the three that still need following up. Pages, the review pack and the reform summary view
// (migration 0043) all count open decisions this way.
export const DECISION_STATUSES = ['open', 'in_progress', 'on_hold', 'implemented', 'closed', 'cancelled'] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

/** Still to follow up: open, in progress or on hold. */
export const OPEN_DECISION_STATUSES: readonly DecisionStatus[] = ['open', 'in_progress', 'on_hold'];

/** The same list for SQL: `x.status in ${OPEN_DECISION_SQL}`. Constant text, never user input. */
export const OPEN_DECISION_SQL = `(${OPEN_DECISION_STATUSES.map((s) => `'${s}'`).join(', ')})`;

export const isDecisionStatus = (value: unknown): value is DecisionStatus => typeof value === 'string' && (DECISION_STATUSES as readonly string[]).includes(value);
