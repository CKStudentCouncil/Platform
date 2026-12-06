import { describe, expect, it } from 'vitest';
import { VotableType } from './models/agenda';
import { meetingQuorum, voteThreshold, voteThresholdLabel } from './voting';

describe('meetingQuorum', () => {
  it.each([
    [30, 0, 6],
    [31, 0, 7],
    [30, 5, 5],
    [30, 30, 0],
    [1, 0, 1],
    [0, 0, 0],
  ])('%i members, %i excused: %i must sign in', (total, excused, expected) => {
    expect(meetingQuorum(total, excused)).toBe(expected);
  });
});

describe('voteThreshold', () => {
  const none = {};

  it('needs more than half of those present for an absolute majority', () => {
    expect(voteThreshold(VotableType.Absolute, 20, none)).toBe(10);
    expect(voteThreshold(VotableType.Absolute, 21, none)).toBe(11);
    expect(voteThreshold(VotableType.Absolute, 0, none)).toBe(0);
  });

  it('needs two thirds of those present, rounded up', () => {
    expect(voteThreshold(VotableType.AbsoluteTwoThirds, 30, none)).toBe(20);
    expect(voteThreshold(VotableType.AbsoluteTwoThirds, 20, none)).toBe(14);
    expect(voteThreshold(VotableType.AbsoluteTwoThirds, 1, none)).toBe(1);
  });

  it('needs half of the votes cast for a relative majority, whoever is present', () => {
    const results = { 同意: ['101', '102', '201'], 反對: ['202'], 棄權: [] };
    expect(voteThreshold(VotableType.Relative, 99, results)).toBe(2);
    expect(voteThreshold(VotableType.Relative, 99, none)).toBe(0);
  });

  it('is 0 for a kind of vote it does not know', () => {
    expect(voteThreshold(new VotableType('Unheard', '?'), 20, none)).toBe(0);
  });
});

describe('voteThresholdLabel', () => {
  it.each([
    [VotableType.Absolute, '出席半數'],
    [VotableType.AbsoluteTwoThirds, '出席三分之二'],
    [VotableType.Relative, '相對多數'],
    [new VotableType('Unheard', '?'), ''],
  ])('%o', (type, label) => {
    expect(voteThresholdLabel(type)).toBe(label);
  });
});
