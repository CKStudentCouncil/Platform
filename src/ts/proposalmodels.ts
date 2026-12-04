import { collection, doc, getDoc, orderBy, query, Timestamp, writeBatch } from 'firebase/firestore';
import type { DocumentReference } from 'firebase/firestore';
import { firestoreDefaultConverter, useCollection, useDocument, useFirestore } from 'vuefire';
import type { FirestoreDataConverter } from '@firebase/firestore';
import { guardListener } from 'src/ts/firestore.ts';
import { proposalContentForSigning } from 'app/shared/proposal-signing';

export type Person = [string, string, string];

export interface PersonRecord {
  classNum: string;
  jobTitle: string;
  name: string;
}

export function personToRecord(p: Person): PersonRecord {
  return { classNum: p[0], jobTitle: p[1], name: p[2] };
}

export function recordToPerson(r: PersonRecord): Person {
  return [r.classNum ?? '', r.jobTitle ?? '', r.name ?? ''];
}

export interface Proposal {
  title: string;
  content: string;
  type: string;
  proposer: string;
  reign: string;
  basis?: string;
  done?: boolean;
  attachments?: string[];
  cosigners?: PersonRecord[];
  uploadedAt: Date;
  submittedAt?: Date;
  /** Stamped by the `cosignProposal` function whenever it records an endorsement; absent until then. */
  lastEndorsedAt?: Timestamp | null;
}

export interface ProposalId extends Proposal {
  id: string;
}

export const proposalConverter: FirestoreDataConverter<Proposal | null> = {
  toFirestore(data: any) {
    const out = { ...data };

    if (out.uploadedAt) {
      out.uploadedAt = Timestamp.fromDate(out.uploadedAt);
    }

    if (out.submittedAt) {
      out.submittedAt = Timestamp.fromDate(out.submittedAt);
    }

    if (Array.isArray(out.proposer)) {
      out.proposer = personToRecord(out.proposer as Person);
    }

    if (Array.isArray(out.cosigners)) {
      out.cosigners = out.cosigners.map((c: Person | PersonRecord) => (Array.isArray(c) ? personToRecord(c) : c));
    }

    return firestoreDefaultConverter.toFirestore(out);
  },
  fromFirestore(snapshot, options) {
    const data = firestoreDefaultConverter.fromFirestore(snapshot, options);
    if (!data) return null;

    if (data.uploadedAt) {
      data.uploadedAt = new Date(data.uploadedAt.toMillis());
    }

    if (data.submittedAt) {
      data.submittedAt = new Date(data.submittedAt.toMillis());
    }

    // Older signatures could be written by the proposal owner. Display only
    // endorsements recorded by the signing callable.
    data.cosigners = [];
    return data as unknown as Proposal;
  },
};

function endorsementRef(proposal: DocumentReference<Proposal | null>) {
  return doc(proposal.withConverter(null), 'endorsements', 'verified');
}

type Endorsements = { displayedContent?: string; signers?: PersonRecord[] } | undefined;
// Keyed by the proposal and the moment it was last endorsed, so a newer endorsement is never served from here.
const endorsementCache = new Map<string, Endorsements>();

export async function readProposalEndorsements(ref: DocumentReference<Proposal | null>, proposal: Proposal): Promise<PersonRecord[]> {
  // The endorsements document is written only by the `cosignProposal` function, which stamps `lastEndorsedAt`
  // on the proposal in the same transaction. No stamp means no endorsements, and nothing to read: this used to
  // be one read per proposal, repeated for every proposal on every snapshot of its collection.
  const stamp = proposal.lastEndorsedAt;
  if (!stamp) return [];
  const key = `${ref.path}|${stamp.toMillis()}`;
  if (!endorsementCache.has(key)) {
    endorsementCache.set(key, (await getDoc(endorsementRef(ref))).data());
  }
  const endorsements = endorsementCache.get(key);
  return endorsements?.displayedContent === proposalContentForSigning(proposal) ? (endorsements.signers ?? []) : [];
}

export async function deleteProposalWithEndorsements(ref: DocumentReference<Proposal | null>) {
  const batch = writeBatch(ref.firestore);
  batch.delete(endorsementRef(ref));
  batch.delete(ref.withConverter(null));
  await batch.commit();
}

export function rawUserProposalCollectionLaw(userId: string) {
  const db = useFirestore();
  return collection(db, `proposal/law/${userId}/`).withConverter(proposalConverter);
}

export function userProposalCollectionLaw(userId: string) {
  return guardListener(useCollection(query(rawUserProposalCollectionLaw(userId), orderBy('uploadedAt', 'desc'))), 'userProposalCollectionLaw');
}

export function getProposalLaw(userId: string, proposalId: string) {
  return guardListener(useDocument(doc(rawUserProposalCollectionLaw(userId), proposalId)), 'getProposalLaw');
}

export function rawUserProposalCollectionGeneral(userId: string) {
  const db = useFirestore();
  return collection(db, `proposal/general/${userId}/`).withConverter(proposalConverter);
}

export function userProposalCollectionGeneral(userId: string) {
  return guardListener(
    useCollection(query(rawUserProposalCollectionGeneral(userId), orderBy('uploadedAt', 'desc'))),
    'userProposalCollectionGeneral',
  );
}

export function getProposalGeneral(userId: string, proposalId: string) {
  return guardListener(useDocument(doc(rawUserProposalCollectionGeneral(userId), proposalId)), 'getProposalGeneral');
}

export function rawUserProposalCollectionPresentation(userId: string) {
  const db = useFirestore();
  return collection(db, `proposal/presentation/${userId}/`).withConverter(proposalConverter);
}

export function userProposalCollectionPresentation(userId: string) {
  return guardListener(
    useCollection(query(rawUserProposalCollectionPresentation(userId), orderBy('uploadedAt', 'desc'))),
    'userProposalCollectionPresentation',
  );
}

export function getProposal(userId: string, proposalId: string) {
  return guardListener(useDocument(doc(rawUserProposalCollectionPresentation(userId), proposalId)), 'getProposalPresentation');
}

export function generateProposalId(type: string, date: Date, clazz: string, seatnumber: string, proposername: string): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  const second = String(date.getSeconds()).padStart(2, '0');

  return `${type}_${year}${month}${day}_${hour}:${minute}:${second}_${clazz}${seatnumber}${proposername}`;
}

export function parseProposalId(proposalId: string): { date: Date; index: number } | null {
  const match = proposalId.match(/^(\d{4})(\d{2})(\d{2})_(\d+)$/);
  if (!match) return null;

  const year = match[1];
  const month = match[2];
  const day = match[3];
  const index = match[4];

  if (!year || !month || !day || !index) return null;

  return {
    date: new Date(parseInt(year), parseInt(month) - 1, parseInt(day)),
    index: parseInt(index),
  };
}

export function translateProposalType(type: string, role?: number): string {
  const typeMap: Record<string, string> = {
    law: '法律修正案',
    general: '一般提案',
    presentation: '專案報告',
    ...(role === 25 && {
      nomination: '人事案',
      election: '學代選舉案',
    }),
  };
  return typeMap[type] || '';
}
