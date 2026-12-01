// The words for who an update is waiting for (decision 189), in English and French.
import { describe, expect, it } from 'vitest';
import { waitingForText } from '../../src/lib/waiting-for';

describe('waiting for', () => {
  it('names one person, a short list, or the first three and how many more', () => {
    expect(waitingForText('en', { chosen: true, names: ['Mike Nkongolo'] })).toBe('Waiting for Mike Nkongolo');
    expect(waitingForText('en', { chosen: false, names: ['Ana', 'Ben'] })).toBe('Waiting for any of Ana or Ben');
    expect(waitingForText('en', { chosen: false, names: ['Ana', 'Ben', 'Cleo'] })).toBe('Waiting for any of Ana, Ben or Cleo');
    expect(waitingForText('en', { chosen: false, names: ['Ana', 'Ben', 'Cleo', 'Dan', 'Eve'] })).toBe('Waiting for any of Ana, Ben, Cleo or 2 others');
    expect(waitingForText('fr', { chosen: true, names: ['Mike Nkongolo'] })).toBe('En attente de Mike Nkongolo');
    expect(waitingForText('fr', { chosen: false, names: ['Ana', 'Ben'] })).toBe('En attente de Ana ou Ben');
  });

  it('says plainly when nobody may approve it yet', () => {
    expect(waitingForText('en', { chosen: false, names: [] })).toBe('Nobody can approve this yet. Ask an administrator to give someone approval rights.');
    expect(waitingForText('fr', { chosen: false, names: [] })).toMatch(/^Personne ne peut encore/);
  });
});
