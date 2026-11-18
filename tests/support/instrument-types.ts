// The twelve kinds of reform instrument, in list order (migration 0036, decision 142). The gate
// tests use it as the list; a database test checks it against lookup_values and the CHECK on
// deliverables.instrument_type.
export const INSTRUMENT_TYPES = [
  'law',
  'decree',
  'ministerial_order',
  'regulation',
  'standards_norms',
  'policy_framework',
  'roadmap',
  'regulatory_guideline',
  'methodology',
  'institutional_framework',
  'mou',
  'technical_instrument',
];
