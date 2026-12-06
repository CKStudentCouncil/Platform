import { describe, expect, it } from 'vitest';
import {
  attendanceByClass,
  awardForRate,
  classifyClasses,
  consecutiveAbsences,
  countedMeetingCount,
  serviceHours,
  type AttendanceMeeting,
} from './attendance';
import type { Account } from './models/account';

const account = (clazz: string | undefined, name = `班代${clazz}`): Account => ({
  uid: `uid-${name}`,
  name,
  email: `${name}@example.com`,
  ...(clazz === undefined ? {} : { clazz }),
});

const meeting = (participants: string[], absentClasses: string[] = [], exemptFromAttendance = false): AttendanceMeeting => ({
  participants,
  absentClasses,
  exemptFromAttendance,
});

describe('attendanceByClass', () => {
  const accounts = [account('101'), account('102'), account('201')];

  it('counts attended, excused and unexcused meetings per class', () => {
    const meetings = [meeting(['101', '102'], ['201']), meeting(['101'], ['102']), meeting(['101'])];
    const [c101, c102, c201] = attendanceByClass(accounts, meetings);
    expect(c101).toMatchObject({ clazz: '101', attendedMeetings: 3, scheduledAbsence: 0, unscheduledAbsence: 0, attendanceRate: 1 });
    expect(c102).toMatchObject({ clazz: '102', attendedMeetings: 1, scheduledAbsence: 1, unscheduledAbsence: 1 });
    expect(c102?.attendanceRate).toBeCloseTo(1 / 3);
    expect(c201).toMatchObject({ clazz: '201', attendedMeetings: 0, scheduledAbsence: 1, unscheduledAbsence: 2, attendanceRate: 0 });
  });

  it('does not excuse a class that scheduled an absence and then came anyway', () => {
    const [c101] = attendanceByClass([account('101')], [meeting(['101'], ['101'])]);
    expect(c101).toMatchObject({ attendedMeetings: 1, scheduledAbsence: 0, unscheduledAbsence: 0 });
  });

  it('ignores meetings exempted from attendance, for and against', () => {
    const [c101] = attendanceByClass([account('101')], [meeting(['101']), meeting([], [], true), meeting(['101'], [], true)]);
    expect(c101).toMatchObject({ attendedMeetings: 1, unscheduledAbsence: 0, attendanceRate: 1 });
  });

  it('skips meetings that are missing', () => {
    const [c101] = attendanceByClass([account('101')], [null, meeting(['101']), undefined]);
    expect(c101).toMatchObject({ attendedMeetings: 1, attendanceRate: 1 });
  });

  it('has no rate (NaN) before any meeting has been counted', () => {
    const [c101] = attendanceByClass([account('101')], []);
    expect(c101?.attendanceRate).toBeNaN();
  });

  it('lists accounts without a class nowhere', () => {
    expect(attendanceByClass([account(undefined, '幹部'), account('', '其他')], [meeting(['101'])])).toEqual([]);
  });

  it('ignores participants that are not a class with an account', () => {
    const rows = attendanceByClass([account('101')], [meeting(['101', '999'], ['888'])]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.attendedMeetings).toBe(1);
  });

  it('lists a class with several accounts once, under the name of the last', () => {
    const rows = attendanceByClass([account('101', '甲'), account('101', '乙')], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe('乙');
  });

  it('lists the classes in ascending order, as the report always has', () => {
    // Class names are integer-like keys, which an object always enumerates in ascending order. The attendance
    // table's row order depends on it, so it is pinned here: do not swap the object for a Map without meaning to.
    const rows = attendanceByClass([account('301'), account('101'), account('201')], []);
    expect(rows.map((row) => row.clazz)).toEqual(['101', '201', '301']);
  });

  it('cannot be reached through Object.prototype keys', () => {
    const rows = attendanceByClass([account('constructor'), account('__proto__')], [meeting(['constructor', '__proto__', 'toString'])]);
    expect(rows.map((row) => [row.clazz, row.attendedMeetings])).toEqual([
      ['constructor', 1],
      ['__proto__', 1],
    ]);
  });
});

describe('consecutiveAbsences', () => {
  const accounts = [account('101'), account('102')];

  it('counts the meetings missed without an excuse, up to the latest', () => {
    // newest first: the latest two meetings were missed by 101, the one before it was attended
    const meetings = [meeting(['102']), meeting(['102']), meeting(['101', '102'])];
    expect(consecutiveAbsences(accounts, meetings)).toEqual({ '101': 2, '102': 0 });
  });

  it('is broken by attending, and starts again after it', () => {
    const meetings = [meeting([]), meeting(['101']), meeting([]), meeting([])];
    expect(consecutiveAbsences([account('101')], meetings)).toEqual({ '101': 1 });
  });

  it('is broken by a scheduled absence, which is excused', () => {
    const meetings = [meeting([]), meeting([], ['101']), meeting([])];
    expect(consecutiveAbsences([account('101')], meetings)).toEqual({ '101': 1 });
  });

  it('skips exempted and missing meetings without breaking a streak', () => {
    const meetings = [meeting([]), meeting(['101'], [], true), null, meeting([])];
    expect(consecutiveAbsences([account('101')], meetings)).toEqual({ '101': 2 });
  });

  it('is 0 for a class with no meetings at all', () => {
    expect(consecutiveAbsences([account('101')], [])).toEqual({ '101': 0 });
  });

  it('leaves out accounts without a class', () => {
    expect(consecutiveAbsences([account(undefined), account('')], [meeting([])])).toEqual({});
  });

  it('does not reorder the meetings it was given', () => {
    const meetings = [meeting(['a']), meeting(['b'])];
    const copy = [...meetings];
    consecutiveAbsences(accounts, meetings);
    expect(meetings).toEqual(copy);
  });
});

describe('serviceHours / countedMeetingCount', () => {
  const meetings = [meeting(['101']), meeting(['101', '102']), meeting(['101'], [], true), null, meeting(['102'])];

  it('counts the counted meetings a class attended', () => {
    expect(serviceHours('101', meetings)).toBe(2);
    expect(serviceHours('102', meetings)).toBe(2);
    expect(serviceHours('999', meetings)).toBe(0);
  });

  it('counts the meetings that count at all', () => {
    expect(countedMeetingCount(meetings)).toBe(3);
    expect(countedMeetingCount([])).toBe(0);
  });
});

describe('awardForRate', () => {
  it.each([
    ['perfect attendance', 1, '101', '小功乙支'],
    ['exactly 80%', 0.8, '101', '嘉獎兩支'],
    ['just under 80%', 0.79, '101', '嘉獎乙支'],
    ['exactly 60%', 0.6, '101', '嘉獎乙支'],
    ['just under 60%', 0.59, '101', ''],
    ['nothing', 0, '101', ''],
    ['no rate yet', NaN, '101', ''],
    ['perfect attendance, third year', 1, '301', '小功乙支'],
    ['exactly 70%, third year', 0.7, '301', '嘉獎兩支'],
    ['just under 70%, third year', 0.69, '301', '嘉獎乙支'],
    ['exactly 50%, third year', 0.5, '301', '嘉獎乙支'],
    ['just under 50%, third year', 0.49, '301', ''],
    ['75% is enough for a third year but not a first', 0.75, '301', '嘉獎兩支'],
    ['75% is not enough for a first year', 0.75, '101', '嘉獎乙支'],
  ])('%s', (_label, rate, clazz, expected) => {
    expect(awardForRate(rate, clazz)).toBe(expected);
  });
});

describe('classifyClasses', () => {
  it('sorts every class into attended, excused or absent, once, in account order', () => {
    const accounts = [account('301'), account('101'), account('102'), account('101', '另一位'), account('201')];
    expect(classifyClasses(accounts, { participants: ['101'], absentClasses: ['102'] })).toEqual({
      attended: ['101'],
      scheduledAbsence: ['102'],
      absent: ['301', '201'],
    });
  });

  it('counts a class that scheduled an absence and came as attended', () => {
    expect(classifyClasses([account('101')], { participants: ['101'], absentClasses: ['101'] })).toEqual({
      attended: ['101'],
      scheduledAbsence: [],
      absent: [],
    });
  });

  it("treats an account without a class as the class ''", () => {
    expect(classifyClasses([account(undefined)], { participants: [], absentClasses: [] }).absent).toEqual(['']);
  });
});
