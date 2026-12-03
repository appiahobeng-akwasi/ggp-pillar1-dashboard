// The people a bulk upload can be sent to (decision 181), for the upload panel on the Bulk upload
// page and on the corrected-file page: everyone who may approve something here, for one reform
// or another, or indicator values. Which of them may approve the file is known once it is read.
import { approverCandidatesForAny, bulkApproverProbes, type ApproverCandidate } from '../approvers';
import { asUser } from '../server-db';

type User = NonNullable<App.Locals['user']>;

export async function uploadApprovers(user: User): Promise<ApproverCandidate[]> {
  const { rows } = await asUser(user.claims, (db) => db.query<{ reform_id: string }>('select reform_id from reforms order by reform_id'));
  return approverCandidatesForAny(user, bulkApproverProbes(rows.map((r) => r.reform_id)));
}
