import { Timestamp } from 'firebase/firestore';
import type * as FirestoreModule from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestore = vi.hoisted(() => ({
  getDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof FirestoreModule>()),
  doc: vi.fn((parent: { path: string }, ...segments: string[]) => ({ path: [parent.path, ...segments].join('/') })),
  getDoc: firestore.getDoc,
  writeBatch: firestore.writeBatch,
}));

import { proposalContentForSigning } from 'app/shared/proposal-signing';
import {
  deleteProposalWithEndorsements,
  generateProposalId,
  personToRecord,
  proposalConverter,
  readProposalEndorsements,
  translateProposalType,
  type Person,
  type UserProposal,
} from './user-proposal';

/** The part of a snapshot VueFire's default converter reads. */
const snapshotOf = (id: string, data: Record<string, unknown> | undefined) => ({ id, exists: () => data !== undefined, data: () => data });
const read = (id: string, data: Record<string, unknown> | undefined) => proposalConverter.fromFirestore(snapshotOf(id, data) as never);
// The converter is typed for Firestore's own field values; these tests hand it the plain objects the pages do.
const toFirestore = (data: unknown) => proposalConverter.toFirestore(data as never) as Record<string, unknown>;

describe('personToRecord', () => {
  it('names the three parts of a person', () => {
    expect(personToRecord(['101', '班代', '王小明'])).toEqual({ classNum: '101', jobTitle: '班代', name: '王小明' });
  });
});

describe('proposalConverter.toFirestore', () => {
  const base = { title: '標題', content: '內容', type: 'law', reign: '79-1' };

  it('stores dates as timestamps', () => {
    const uploadedAt = new Date('2026-03-01T08:00:00Z');
    const submittedAt = new Date('2026-03-02T08:00:00Z');
    const out = toFirestore({ ...base, uploadedAt, submittedAt });
    expect(out.uploadedAt).toBeInstanceOf(Timestamp);
    expect((out.uploadedAt as Timestamp).toMillis()).toBe(uploadedAt.getTime());
    expect((out.submittedAt as Timestamp).toMillis()).toBe(submittedAt.getTime());
  });

  it('stores the proposer and cosigners as records, whichever form they arrive in', () => {
    const proposer: Person = ['101', '班代', '王小明'];
    const record = { classNum: '202', jobTitle: '班代', name: '李小華' };
    const out = toFirestore({ ...base, proposer, cosigners: [['303', '班代', '陳小美'], record] });
    expect(out.proposer).toEqual({ classNum: '101', jobTitle: '班代', name: '王小明' });
    expect(out.cosigners).toEqual([{ classNum: '303', jobTitle: '班代', name: '陳小美' }, record]);
  });

  it('leaves a proposer that is already a name alone', () => {
    expect(toFirestore({ ...base, proposer: '王小明' }).proposer).toBe('王小明');
  });

  it('does not change what it was given', () => {
    const input = { ...base, uploadedAt: new Date(), proposer: ['101', '班代', '王小明'] as Person };
    const copy = structuredClone(input);
    toFirestore(input);
    expect(input).toEqual(copy);
  });
});

describe('proposalConverter.fromFirestore', () => {
  it('turns timestamps back into dates', () => {
    const uploadedAt = Timestamp.fromDate(new Date('2026-03-01T08:00:00Z'));
    const submittedAt = Timestamp.fromDate(new Date('2026-03-02T08:00:00Z'));
    const proposal = read('p1', { title: '標題', uploadedAt, submittedAt });
    expect((proposal as unknown as { id: string }).id).toBe('p1');
    expect(proposal?.uploadedAt).toEqual(new Date('2026-03-01T08:00:00Z'));
    expect(proposal?.submittedAt).toEqual(new Date('2026-03-02T08:00:00Z'));
  });

  it('never trusts cosigners stored on the proposal, which its owner could have written', () => {
    expect(read('p1', { title: '標題', cosigners: [{ classNum: '101', jobTitle: '班代', name: '假的' }] })?.cosigners).toEqual([]);
  });

  it('is null for a document that does not exist', () => {
    expect(read('p1', undefined)).toBeNull();
  });
});

describe('readProposalEndorsements', () => {
  const ref = (path: string) => {
    const self = { path, firestore: {}, withConverter: () => self };
    return self as never;
  };
  const proposal = (overrides: Partial<UserProposal> = {}): UserProposal => ({
    title: '標題',
    content: '內容',
    type: 'law',
    proposer: '王小明',
    reign: '79-1',
    uploadedAt: new Date(),
    ...overrides,
  });
  const endorsements = (forProposal: UserProposal) => ({
    data: () => ({ displayedContent: proposalContentForSigning(forProposal), signers: [{ classNum: '101', jobTitle: '班代', name: '王小明' }] }),
  });

  beforeEach(() => {
    firestore.getDoc.mockReset();
  });

  it('reads nothing for a proposal that was never endorsed', async () => {
    expect(await readProposalEndorsements(ref('proposal/law/u1/never'), proposal())).toEqual([]);
    expect(firestore.getDoc).not.toHaveBeenCalled();
  });

  it('returns the signers when they signed what is shown now', async () => {
    const endorsed = proposal({ lastEndorsedAt: Timestamp.fromMillis(1000) });
    firestore.getDoc.mockResolvedValue(endorsements(endorsed));
    expect(await readProposalEndorsements(ref('proposal/law/u1/signed'), endorsed)).toEqual([{ classNum: '101', jobTitle: '班代', name: '王小明' }]);
  });

  it('returns nobody when the proposal was edited after it was signed', async () => {
    const signed = proposal({ lastEndorsedAt: Timestamp.fromMillis(1000) });
    firestore.getDoc.mockResolvedValue(endorsements(signed));
    expect(await readProposalEndorsements(ref('proposal/law/u1/edited'), { ...signed, content: '改過的內容' })).toEqual([]);
  });

  it('reads once per endorsement, and again after a newer one', async () => {
    const first = proposal({ lastEndorsedAt: Timestamp.fromMillis(1000) });
    firestore.getDoc.mockResolvedValue(endorsements(first));
    const cached = ref('proposal/law/u1/cached');
    await readProposalEndorsements(cached, first);
    await readProposalEndorsements(cached, first);
    expect(firestore.getDoc).toHaveBeenCalledTimes(1);

    const second = { ...first, lastEndorsedAt: Timestamp.fromMillis(2000) };
    firestore.getDoc.mockResolvedValue(endorsements(second));
    await readProposalEndorsements(cached, second);
    expect(firestore.getDoc).toHaveBeenCalledTimes(2);
  });

  it('treats a missing endorsements document as no signers', async () => {
    firestore.getDoc.mockResolvedValue({ data: () => undefined });
    expect(await readProposalEndorsements(ref('proposal/law/u1/missing'), proposal({ lastEndorsedAt: Timestamp.fromMillis(1000) }))).toEqual([]);
  });
});

describe('deleteProposalWithEndorsements', () => {
  it('deletes the proposal and its endorsements in one batch', async () => {
    const batch = { delete: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    firestore.writeBatch.mockReturnValue(batch);
    const self = { path: 'proposal/law/u1/p1', firestore: { app: 'db' }, withConverter: () => self };
    await deleteProposalWithEndorsements(self as never);
    expect(firestore.writeBatch).toHaveBeenCalledWith(self.firestore);
    expect(batch.delete).toHaveBeenCalledTimes(2);
    expect(batch.delete).toHaveBeenCalledWith({ path: 'proposal/law/u1/p1/endorsements/verified' });
    expect(batch.delete).toHaveBeenCalledWith(self);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });
});

describe('generateProposalId', () => {
  it('is the type, the moment and the proposer, zero padded', () => {
    expect(generateProposalId('law', new Date(2026, 2, 4, 5, 6, 7), '101', '5', '王小明')).toBe('law_20260304_05:06:07_1015王小明');
  });

  it('does not pad a two digit month or day', () => {
    expect(generateProposalId('general', new Date(2026, 11, 25, 23, 59, 59), '301', '12', '李')).toBe('general_20261225_23:59:59_30112李');
  });
});

describe('translateProposalType', () => {
  it.each([
    ['law', '法律修正案'],
    ['general', '一般提案'],
    ['presentation', '專案報告'],
  ])('%s', (type, label) => {
    expect(translateProposalType(type)).toBe(label);
  });

  it('knows the extra kinds only for other departments (role 25)', () => {
    expect(translateProposalType('nomination')).toBe('');
    expect(translateProposalType('nomination', 50)).toBe('');
    expect(translateProposalType('nomination', 25)).toBe('人事案');
    expect(translateProposalType('election', 25)).toBe('學代選舉案');
  });

  it('is empty for a kind it does not know', () => {
    expect(translateProposalType('motion')).toBe('');
    expect(translateProposalType('constructor')).toBe('');
  });
});
