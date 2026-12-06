import { describe, expect, it } from 'vitest';
import { proposalContentForSigning } from './proposal-signing';

describe('proposalContentForSigning', () => {
  const proposal = { title: '標題', proposer: { name: '王小明' }, basis: '依據', content: '內容', attachments: ['https://example.com/a'] };

  it('serialises the signed fields in a fixed order', () => {
    expect(proposalContentForSigning(proposal)).toBe(JSON.stringify(['標題', { name: '王小明' }, '依據', '內容', ['https://example.com/a']]));
  });

  it('treats a missing basis and missing attachments as empty, so old proposals sign the same as new ones', () => {
    expect(proposalContentForSigning({ title: 't', proposer: 'p', content: 'c' })).toBe(JSON.stringify(['t', 'p', '', 'c', []]));
  });

  it('ignores fields that are not part of the signature', () => {
    expect(proposalContentForSigning({ ...proposal, signedOff: true, order: 3 } as typeof proposal)).toBe(proposalContentForSigning(proposal));
  });

  it('changes when any signed field changes', () => {
    const original = proposalContentForSigning(proposal);
    expect(proposalContentForSigning({ ...proposal, title: '別的標題' })).not.toBe(original);
    expect(proposalContentForSigning({ ...proposal, content: '別的內容' })).not.toBe(original);
    expect(proposalContentForSigning({ ...proposal, attachments: [] })).not.toBe(original);
  });
});
