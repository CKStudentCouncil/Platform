import { describe, expect, it } from 'vitest';
import { isProposalType, PROPOSAL_TYPES } from './proposal-types';

describe('isProposalType', () => {
  it.each(PROPOSAL_TYPES)('accepts %s', (type) => {
    expect(isProposalType(type)).toBe(true);
  });

  it.each([
    ['unknown string', 'motion'],
    ['empty string', ''],
    ['wrong case', 'Law'],
    ['prototype key', 'constructor'],
    ['number', 1],
    ['null', null],
    ['undefined', undefined],
    ['array', ['law']],
  ])('rejects %s', (_label, value) => {
    expect(isProposalType(value)).toBe(false);
  });

  it('lists the three kinds the Firestore rules know', () => {
    expect([...PROPOSAL_TYPES]).toEqual(['law', 'general', 'presentation']);
  });
});
