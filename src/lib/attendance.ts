import type { Account } from 'src/lib/models/account';
import type { Meeting } from 'src/lib/models/meeting';

/*
 * How attendance is counted. Pure functions over accounts and meetings, so every report on the
 * attendance pages (hours, streaks, awards, the record of one meeting) agrees on the rules:
 *
 *  - attendance is by class, and a class is whatever the account's `clazz` claim says;
 *  - a meeting exempted from attendance counts for nothing, for or against;
 *  - a class that scheduled an absence is excused, unless it showed up anyway.
 */

export type AttendanceMeeting = Pick<Meeting, 'participants' | 'absentClasses' | 'exemptFromAttendance'>;
type MaybeMeeting = AttendanceMeeting | null | undefined;

function countedMeetings<T extends AttendanceMeeting>(meetings: readonly (T | null | undefined)[]): T[] {
  return meetings.filter((meeting): meeting is T => !!meeting && !meeting.exemptFromAttendance);
}

export interface ClassAttendance {
  name: string;
  clazz: string;
  attendedMeetings: number;
  scheduledAbsence: number;
  unscheduledAbsence: number;
  /** Attended over counted meetings: `NaN` before any meeting has been counted. */
  attendanceRate: number;
}

/**
 * One row per class that has an account, in the order the classes are first seen. A class with several
 * accounts is listed under the name of the last one.
 */
export function attendanceByClass(accounts: readonly Account[], meetings: readonly MaybeMeeting[]): ClassAttendance[] {
  // No prototype: a class name is whatever a claim says, and must not be able to reach `Object.prototype`.
  const byClass = Object.create(null) as Record<string, ClassAttendance>;
  for (const account of accounts) {
    if (!account.clazz) continue;
    byClass[account.clazz] = {
      name: account.name,
      clazz: account.clazz,
      attendedMeetings: 0,
      scheduledAbsence: 0,
      unscheduledAbsence: 0,
      attendanceRate: 0,
    };
  }
  const counted = countedMeetings(meetings);
  for (const meeting of counted) {
    for (const clazz of meeting.participants) {
      const entry = byClass[clazz];
      if (entry) entry.attendedMeetings++;
    }
    for (const clazz of meeting.absentClasses) {
      const entry = byClass[clazz];
      if (!entry || meeting.participants.includes(clazz)) continue;
      entry.scheduledAbsence++;
    }
  }
  for (const entry of Object.values(byClass)) {
    entry.attendanceRate = entry.attendedMeetings / counted.length;
    entry.unscheduledAbsence = counted.length - entry.attendedMeetings - entry.scheduledAbsence;
  }
  return Object.values(byClass);
}

/**
 * How many meetings in a row, up to the latest one, each class has missed without an excuse.
 *
 * @param meetingsNewestFirst - the order the meeting lists are read in
 */
export function consecutiveAbsences(accounts: readonly Account[], meetingsNewestFirst: readonly MaybeMeeting[]): Record<string, number> {
  const oldestFirst = countedMeetings(meetingsNewestFirst).reverse();
  const streaks = Object.create(null) as Record<string, number>;
  for (const account of accounts) {
    const clazz = account.clazz;
    if (!clazz) continue;
    let streak = 0;
    for (const meeting of oldestFirst) {
      if (!meeting.participants.includes(clazz) && !meeting.absentClasses.includes(clazz)) streak++;
      else streak = 0;
    }
    streaks[clazz] = streak;
  }
  return streaks;
}

/** The counted meetings a class attended. */
export function serviceHours(clazz: string, meetings: readonly MaybeMeeting[]): number {
  return countedMeetings(meetings).filter((meeting) => meeting.participants.includes(clazz)).length;
}

/** How many meetings count towards attendance at all. */
export function countedMeetingCount(meetings: readonly MaybeMeeting[]): number {
  return countedMeetings(meetings).length;
}

/**
 * The commendation a class earns for its attendance rate over the term. Third-year classes (`3xx`) are
 * asked for ten points less, since they are away for the exams.
 */
export function awardForRate(rate: number, clazz: string): string {
  const thirdYear = clazz.startsWith('3');
  if (rate == 1) return '小功乙支';
  if (rate >= (thirdYear ? 0.7 : 0.8)) return '嘉獎兩支';
  if (rate >= (thirdYear ? 0.5 : 0.6)) return '嘉獎乙支';
  return '';
}

export interface MeetingClassAttendance {
  attended: string[];
  scheduledAbsence: string[];
  absent: string[];
}

/**
 * Which classes attended one meeting, were excused, or were absent. Every class appears once, in the
 * order of the accounts; an account without a class counts as the class `''`.
 */
export function classifyClasses(accounts: readonly Account[], meeting: Pick<Meeting, 'participants' | 'absentClasses'>): MeetingClassAttendance {
  const result: MeetingClassAttendance = { attended: [], scheduledAbsence: [], absent: [] };
  const seen = new Set<string>();
  for (const account of accounts) {
    const clazz = account.clazz ?? '';
    if (seen.has(clazz)) continue;
    seen.add(clazz);
    if (meeting.participants.includes(clazz)) {
      result.attended.push(clazz);
    } else if (meeting.absentClasses.includes(clazz)) {
      result.scheduledAbsence.push(clazz);
    } else {
      result.absent.push(clazz);
    }
  }
  return result;
}
