import { VotableType } from 'src/lib/models/agenda';

/*
 * The rules that decide when a meeting may start and when a choice has won. Pure, so the host screens
 * and the tests share one definition.
 */

/**
 * How many must sign in for a meeting to be legal: a fifth of the members, not counting the classes
 * that scheduled an absence (rounded up).
 *
 * @param totalMembers - class representatives plus the chair and the vice chair
 * @param excused - classes that scheduled an absence
 */
export function meetingQuorum(totalMembers: number, excused: number): number {
  return Math.ceil((totalMembers - excused) / 5);
}

/**
 * How many votes a choice needs to pass, by the kind of vote:
 *  - absolute: half of those present;
 *  - two thirds: two thirds of those present;
 *  - relative: half of the votes cast so far.
 *
 * @param present - classes signed in to the meeting
 * @param results - the classes that voted for each choice
 * @returns 0 for a kind of vote this does not know
 */
export function voteThreshold(type: VotableType, present: number, results: Record<string, string[]>): number {
  switch (type.firebase) {
    case VotableType.Absolute.firebase:
      return Math.ceil(present / 2);
    case VotableType.AbsoluteTwoThirds.firebase:
      return Math.ceil((present / 3) * 2);
    case VotableType.Relative.firebase: {
      let cast = 0;
      for (const classes of Object.values(results)) {
        cast += classes.length;
      }
      return Math.ceil(cast / 2);
    }
  }
  return 0;
}

/** What {@link voteThreshold} counts, in words, for the line under the tally. */
export function voteThresholdLabel(type: VotableType): string {
  switch (type.firebase) {
    case VotableType.Absolute.firebase:
      return '出席半數';
    case VotableType.AbsoluteTwoThirds.firebase:
      return '出席三分之二';
    case VotableType.Relative.firebase:
      return '相對多數';
  }
  return '';
}
