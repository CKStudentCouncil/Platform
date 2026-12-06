import { collection, doc, orderBy, query } from 'firebase/firestore';
import { firestoreDefaultConverter, useCollection, useDocument, useFirestore } from 'vuefire';
import type { FirestoreDataConverter } from '@firebase/firestore';
import { guardListener } from 'src/lib/errors/firestore-errors';

/*
 * What a meeting is about: the proposals on its agenda and the votables each one puts to a vote.
 * (Proposals that members file before a meeting live in ./user-proposal.)
 */

export interface AgendaProposal {
  attachments: string[];
  proposer: string;
  activeVotable?: string | null;
  title: string;
  content: string;
  order: number;
  speakRequests: string[];
  /** Set by the host when it takes a class's vote back, so that class (and only it) reloads its vote. */
  voteRemoved?: { clazz: string; at: number } | null;
}

export interface AgendaProposalId extends AgendaProposal {
  id: string;
}

export function rawProposalCollection(meetingId: string) {
  const db = useFirestore();
  return collection(db, `meetings/${meetingId}/proposals`);
}

export function proposalCollection(meetingId: string) {
  return guardListener(useCollection(query(rawProposalCollection(meetingId), orderBy('order'))), 'proposalCollection');
}

export function getProposal(meetingId: string, proposalId: string) {
  return guardListener(useDocument(doc(rawProposalCollection(meetingId), proposalId)), 'getProposal');
}

export interface Votable {
  choices: string[];
  question: string;
  order: number;
  type: VotableType;
  results: Record<string, string[]>;
  voters?: Record<string, string>; // class -> the choice it voted for
}

export class VotableType {
  static Absolute = new VotableType('Absolute', '絕對多數決');
  static AbsoluteTwoThirds = new VotableType('AbsoluteTwoThirds', '>=出席班代2/3');
  static Relative = new VotableType('Relative', '相對多數決');
  static VALUES = {
    Absolute: VotableType.Absolute,
    AbsoluteTwoThirds: VotableType.AbsoluteTwoThirds,
    Relative: VotableType.Relative,
  } as Record<string, VotableType>;

  constructor(
    public firebase: string,
    public translation: string,
  ) {}
}

const votableConverter: FirestoreDataConverter<Votable | null> = {
  toFirestore(data: any) {
    data.type = data.type.firebase;
    return firestoreDefaultConverter.toFirestore(data);
  },
  fromFirestore(snapshot, options) {
    const data = firestoreDefaultConverter.fromFirestore(snapshot, options);
    if (!data) return null;
    // Own keys only: `type` is stored data, and a name on Object.prototype must not pass for a kind of vote.
    if (typeof data.type === 'string' && Object.hasOwn(VotableType.VALUES, data.type)) data.type = VotableType.VALUES[data.type];
    else data.type = VotableType.Absolute;
    return data as unknown as Votable;
  },
};

export function rawVotableCollection(meetingId: string, proposalId: string) {
  const db = useFirestore();
  return collection(db, `meetings/${meetingId}/proposals/${proposalId}/votables`).withConverter(votableConverter);
}

export function votableCollection(meetingId: string, proposalId: string) {
  return guardListener(useCollection(query(rawVotableCollection(meetingId, proposalId), orderBy('order'))), 'votableCollection');
}

export function getVotable(meetingId: string, proposalId: string, votableId: string) {
  return guardListener(useDocument(doc(rawVotableCollection(meetingId, proposalId), votableId)), 'getVotable');
}
