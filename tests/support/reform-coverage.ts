// The rules that check a reform's own details (decision 152). Rule set 1.4.0 adds `reform` to the
// `applies_to` list of the eleven rules that already checked every other record a submission can
// carry; nothing else about those rules changed. Earlier rule sets (1.0.0 to 1.3.0, all still
// stored) do not name a reform in any blocking rule, so under them the gate refuses a reform row
// and the form is not offered. withoutReformCovered() gives a rule set document as it stood
// before that change, for the tests of that safety net and of rule set 1.3.0.

/** The rules that 1.4.0 applies to a reform as well. */
export const RULES_THAT_CHECK_A_REFORM = ['B01', 'B02', 'B03', 'B04', 'B05', 'B10', 'B11', 'B14', 'X01', 'X02', 'Q08'] as const;

type RuleDoc = { id: string; applies_to: string[] };

/** A copy of a rule set document with `reform` taken out of those rules. The version is unchanged. */
export function withoutReformCovered<T>(document: T): T {
  const copy = structuredClone(document) as T & { rules: RuleDoc[] };
  for (const rule of copy.rules) {
    if ((RULES_THAT_CHECK_A_REFORM as readonly string[]).includes(rule.id)) rule.applies_to = rule.applies_to.filter((entity) => entity !== 'reform');
  }
  return copy;
}
