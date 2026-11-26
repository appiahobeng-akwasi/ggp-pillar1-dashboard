// Reads the executive report for the signed-in person (decision 178): the Executive page's own
// loader, read through row-level security as them, then the report's figures. Programme staff
// only, through the same rule as Reviews (src/lib/shell.ts): counterparts get nothing.
import { loadExecutiveData } from '../executive-data';
import { asUser, type Profile } from '../server-db';
import { accessFor } from '../shell';
import type { AuthClaims } from '../auth';
import { buildExecutiveReport, type ExecutiveReport } from './executive';
import type { ReportMeta } from './render';

export const mayReadReport = (role: string): boolean => accessFor(role).internal;

export async function loadReport(user: Profile & { claims: AuthClaims }): Promise<{ report: ExecutiveReport; meta: ReportMeta } | null> {
  if (!mayReadReport(user.role)) return null;
  const report = buildExecutiveReport(await asUser(user.claims, loadExecutiveData));
  return { report, meta: { generatedAt: new Date().toISOString(), generatedBy: user.name || user.email } };
}
