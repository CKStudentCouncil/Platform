import { describe, expect, it, vi } from 'vitest';
import type * as FirestoreModule from 'firebase/firestore';
import type * as VuefireModule from 'vuefire';

// `collection(...).withConverter(converter)` hands back the converter itself, so the converter can be tested on its own.
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof FirestoreModule>()),
  collection: vi.fn(() => ({ withConverter: (converter: unknown) => converter })),
}));
vi.mock('vuefire', async (importOriginal) => ({ ...(await importOriginal<typeof VuefireModule>()), useFirestore: () => ({}) }));

import { rawVotableCollection, VotableType } from './agenda';

const converter = rawVotableCollection('m1', 'p1') as unknown as {
  toFirestore: (data: unknown) => Record<string, unknown>;
  fromFirestore: (snapshot: unknown) => Record<string, unknown> | null;
};
const snapshotOf = (data: Record<string, unknown> | undefined) => ({ id: 'v1', exists: () => data !== undefined, data: () => data });

describe('VotableType', () => {
  it('knows the three kinds of vote by their Firestore name', () => {
    expect(Object.keys(VotableType.VALUES)).toEqual(['Absolute', 'AbsoluteTwoThirds', 'Relative']);
    for (const [name, type] of Object.entries(VotableType.VALUES)) expect(type.firebase).toBe(name);
  });

  it('has a Chinese name for each kind', () => {
    expect(VotableType.Absolute.translation).toBe('絕對多數決');
    expect(VotableType.AbsoluteTwoThirds.translation).toBe('>=出席班代2/3');
    expect(VotableType.Relative.translation).toBe('相對多數決');
  });
});

describe('votable converter', () => {
  it('stores the kind of vote by name', () => {
    const out = converter.toFirestore({ question: '案', choices: ['同意'], order: 1, results: {}, type: VotableType.Relative });
    expect(out.type).toBe('Relative');
    expect(out.question).toBe('案');
  });

  it.each(Object.entries(VotableType.VALUES))('reads %s back as its kind', (name, type) => {
    expect(converter.fromFirestore(snapshotOf({ type: name }))?.type).toBe(type);
  });

  it.each([
    ['one it does not know', 'Plurality'],
    ['one that is not a string', 7],
    ['nothing', undefined],
    ['a name on Object.prototype', 'constructor'],
  ])('reads %s as an absolute majority', (_label, type) => {
    expect(converter.fromFirestore(snapshotOf({ type }))?.type).toBe(VotableType.Absolute);
  });

  it('is null for a votable that does not exist', () => {
    expect(converter.fromFirestore(snapshotOf(undefined))).toBeNull();
  });
});
