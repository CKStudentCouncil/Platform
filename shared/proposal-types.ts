/**
 * The kinds of proposal a user can file. Each kind is its own collection under `proposal/{type}/{userId}`,
 * and `firebase/firestore.rules` repeats this list in `isProposalType`, so change both together.
 */
export const PROPOSAL_TYPES = ['law', 'general', 'presentation'] as const;

export type ProposalType = (typeof PROPOSAL_TYPES)[number];

export function isProposalType(value: unknown): value is ProposalType {
  return typeof value === 'string' && (PROPOSAL_TYPES as readonly string[]).includes(value);
}
