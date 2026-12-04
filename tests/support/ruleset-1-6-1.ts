// Rule set 1.6.1 (decision 211) changes only B09's messages: it says which is missing, the evidence
// or the completion date, where 1.6.0 and earlier had one message for both. What passes is the same.
export const B09_MESSAGES_BEFORE_1_6_1 = {
  message_en: 'Row {row}: marked complete with no evidence or completion date. Attach the evidence (minute, letter, report) and the date.',
  message_fr: "Ligne {row} : marqué terminé sans preuve ni date d'achèvement. Joignez la preuve (procès-verbal, lettre, rapport) et la date.",
};

/** The rules of the file as they were before 1.6.1: B09 with its one message. */
export function rulesBefore1_6_1<T extends { id: string }>(rules: readonly T[]): T[] {
  return rules.map((rule) => {
    if (rule.id !== 'B09') return rule;
    const { message_variants: _variants, ...rest } = rule as T & { message_variants?: unknown };
    return { ...rest, ...B09_MESSAGES_BEFORE_1_6_1 } as unknown as T;
  });
}
