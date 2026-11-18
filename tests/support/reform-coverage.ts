// What the rule set would have to say before a reform's details can go through the gate
// (decision 165, open question 80). Rule set 1.4.0 names `reform` in one rule only (Q06, the
// rating set by hand), so under it the gate has no blocking rule for a reform and refuses the
// row. This is NOT a rule set: it is the current one with `reform` added to the rules that check
// every record a submission can carry, so the tests can show the route working end to end once
// the Project Lead approves that change. Nothing here is loaded by the application.

/** The rules that apply to every submittable record today; a reform's details need the same. */
export const RULES_A_REFORM_NEEDS = ['B01', 'B02', 'B03', 'B04', 'B05', 'B10', 'B11', 'B14', 'X01', 'X02', 'Q08'] as const;

type RuleDoc = { id: string; applies_to: string[] };

/** A copy of a rule set document with `reform` added to those rules. The version is unchanged. */
export function withReformCovered<T>(document: T): T {
  const copy = structuredClone(document) as T & { rules: RuleDoc[] };
  for (const rule of copy.rules) {
    if ((RULES_A_REFORM_NEEDS as readonly string[]).includes(rule.id) && !rule.applies_to.includes('reform')) rule.applies_to.push('reform');
  }
  return copy;
}
