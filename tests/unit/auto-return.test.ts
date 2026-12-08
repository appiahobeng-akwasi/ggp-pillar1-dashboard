// An approval refused by a live check goes back to the sender with the reason (decision 190).
import { describe, expect, it } from 'vitest';
import { t, type MessageKey } from '../../src/i18n';
import { APPROVAL_ERROR_CODES, AUTO_RETURN_CODES, autoReturnNote, errorCode } from '../../src/lib/approvals';

describe('automatic return', () => {
  it('covers the refusals the sender must fix, and leaves the approver\'s own to the approver', () => {
    for (const code of AUTO_RETURN_CODES) expect(APPROVAL_ERROR_CODES).toContain(code);
    for (const code of ['W02', 'W04', 'W05', 'W06', 'W11']) expect(AUTO_RETURN_CODES as readonly string[]).not.toContain(code);
  });

  it('has a reason for the sender in both languages for every code', () => {
    for (const code of AUTO_RETURN_CODES) for (const lang of ['en', 'fr'] as const) expect(t(lang, `approvals.auto_reason_${code}` as MessageKey).length).toBeGreaterThan(20);
  });

  it('says who tried, and what to do, in the sender\'s language', () => {
    expect(autoReturnNote('en', 'Mike Nkongolo', 'B03')).toBe('Returned automatically when Mike Nkongolo tried to approve it: Something this update refers to no longer exists. Correct it and send it again.');
    expect(autoReturnNote('fr', 'Mike Nkongolo', 'B03')).toMatch(/^Renvoyée automatiquement quand Mike Nkongolo a voulu l'approuver : /);
  });

  it('reads a row the database cannot save as one for the sender to complete, not as an unknown failure', () => {
    const refused = Object.assign(new Error('null value in column "name" of relation "milestones" violates not-null constraint'), { code: '23502', table: 'milestones', column: 'name' });
    expect(errorCode(refused)).toBe('W12');
    expect(AUTO_RETURN_CODES).toContain('W12');
    expect(errorCode(new Error('W05: only an active user can approve'))).toBe('W05');
    expect(errorCode(new Error('connection terminated'))).toBe('other');
    expect(errorCode(null)).toBe('other');
  });
});
