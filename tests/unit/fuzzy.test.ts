// Forgiving search (decision 196): slips of the keyboard, missing accents and missing hyphens
// still find a record, and a right spelling still gives exactly what it names.
import { describe, expect, it } from 'vitest';
import { bestOf, compact, editDistance, fold, matchRecord, normalise, prepareQuery, slipsAllowed, wordMatch } from '../../src/lib/fuzzy';
import { rankRecords, type SearchCandidate } from '../../src/lib/search';

const record = (id: string, name: string, kind = 'activity'): SearchCandidate => ({ kind, id, name, reform: 'RA1', is_sample: false, words: name });
const RECORDS = [
  record('AC-RA1-0003', 'Map warehouse receipt regulatory and institutional gaps'),
  record('AC-RA2-0001', 'Review existing microinsurance texts'),
  record('MS-002', 'Validation workshop held', 'milestone'),
  record('RK-004', 'Évaluation des risques climatiques retardée', 'risk'),
  record('DC-010', 'Agricultural finance strategy agreed', 'decision'),
];
const ids = (typed: string) => rankRecords(typed, RECORDS).map((h) => h.id);

describe('what does not count', () => {
  it('case, accents and punctuation', () => {
    expect(fold('Évaluation')).toBe('evaluation');
    expect(normalise('  Map -- warehouse/receipt ')).toBe('map warehouse receipt');
    expect(compact('MS-002')).toBe('ms002');
    expect(ids('evaluation')).toEqual(['RK-004']);
    expect(ids('ms002')).toEqual(['MS-002']);
    expect(ids('VALIDATION workshop')).toEqual(['MS-002']);
  });

  it('little words, when other words are typed', () => {
    expect(prepareQuery('the warehouse of receipts').words).toEqual(['warehouse', 'receipts']);
    expect(prepareQuery('de la').words).toEqual(['de', 'la']);
    expect(ids('review of the existing texts')).toEqual(['AC-RA2-0001']);
  });
});

describe('slips of the keyboard', () => {
  it('a letter wrong, missing, extra or two swapped, by the length of the word', () => {
    expect(slipsAllowed(3)).toBe(0);
    expect(slipsAllowed(4)).toBe(1);
    expect(slipsAllowed(7)).toBe(1);
    expect(slipsAllowed(8)).toBe(2);
    expect(editDistance('warhouse', 'warehouse', 2)).toBe(1);
    expect(editDistance('reciept', 'receipt', 1)).toBe(1);
    expect(editDistance('abcdef', 'uvwxyz', 1)).toBe(2);
  });

  it('finds the record despite the slip, and says it was close', () => {
    expect(ids('warhouse')).toEqual(['AC-RA1-0003']);
    expect(ids('reciept')).toEqual(['AC-RA1-0003']);
    expect(ids('microinsurence')).toEqual(['AC-RA2-0001']);
    expect(ids('agricultral finance')).toEqual(['DC-010']);
    // One letter from Validation, two from Évaluation: both offered, the nearer first.
    expect(ids('valdation')).toEqual(['MS-002', 'RK-004']);
    expect(rankRecords('warhouse', RECORDS)[0]!.close).toBe(true);
    expect(rankRecords('warehouse', RECORDS)[0]!.close).toBe(false);
  });

  it('counts the start of a longer word while one is still typing', () => {
    expect(wordMatch('wareh', 'warehouse')).toBe(0.9);
    expect(wordMatch('warho', 'warehouse')).toBe(0.6);
    expect(ids('warho')).toEqual(['AC-RA1-0003']);
  });

  it('does not stretch short words, or words too far apart', () => {
    expect(wordMatch('map', 'mop')).toBe(0);
    expect(wordMatch('heat', 'help')).toBe(0);
    expect(wordMatch('risk', 'disk')).toBe(0);
    expect(wordMatch('portf', 'pathway')).toBe(0);
    expect(ids('zzzz')).toEqual([]);
    expect(ids('warehouse banana')).toEqual([]);
  });
});

describe('best first', () => {
  it('the exact ID, then an ID that starts with the text, then the text inside a name, then every word', () => {
    const q = prepareQuery('MS-002');
    expect(matchRecord(q, { id: 'MS-002', text: '' })!.score).toBeGreaterThan(matchRecord(q, { id: 'MS-0021', text: '' })!.score);
    expect(matchRecord(prepareQuery('warehouse receipt'), { text: 'Map warehouse receipt gaps' })!.score).toBeGreaterThan(
      matchRecord(prepareQuery('receipt warehouse'), { text: 'Map warehouse receipt gaps' })!.score,
    );
  });

  it('offers words with a slip only when nothing matches as typed', () => {
    const found = [{ match: { score: 900, close: false } }, { match: { score: 460, close: true } }];
    expect(bestOf(found)).toHaveLength(1);
    expect(bestOf([{ match: { score: 460, close: true } }])).toHaveLength(1);
    // "review" is right in one record and one letter from "reviews" elsewhere: only the right one.
    expect(ids('review')).toEqual(['AC-RA2-0001']);
  });
});
