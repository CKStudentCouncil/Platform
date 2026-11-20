export function proposalContentForSigning(proposal: { title?: unknown; proposer?: unknown; basis?: unknown; content?: unknown; attachments?: unknown }): string {
  return JSON.stringify([proposal.title, proposal.proposer, proposal.basis ?? '', proposal.content, proposal.attachments ?? []]);
}
