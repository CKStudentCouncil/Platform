/*
 * The class register: which classes have signed in (or voted), are excused, or are still expected,
 * laid out by grade the way a paper sign-in book is. Pure, so every screen that draws it agrees.
 */

export type SeatStatus = 'present' | 'excused' | 'pending';

export interface Seat {
  clazz: string;
  status: SeatStatus;
}

export interface SeatRow {
  /** `'1'`, `'2'`, `'3'` for the three senior-high years, `'other'` for anything else. */
  grade: string;
  label: string;
  seats: Seat[];
}

const GRADE_LABELS: Record<string, string> = { '1': '高一', '2': '高二', '3': '高三', other: '其他' };

function gradeOf(clazz: string): string {
  return /^[1-3]\d\d$/.test(clazz) ? clazz[0]! : 'other';
}

export function compareClasses(a: string, b: string): number {
  return a.localeCompare(b, 'zh-TW', { numeric: true });
}

/**
 * One row per grade, listing every class that is on the roster, signed in or excused. A class that
 * signed in counts as present even if it had also scheduled an absence, as in `attendance.ts`.
 *
 * @param roster - every class that is expected; may be empty when the meeting keeps no roster
 */
export function buildRegister(roster: readonly string[], present: readonly string[], excused: readonly string[] = []): SeatRow[] {
  const signedIn = new Set(present);
  const away = new Set(excused);
  const classes = [...new Set([...roster, ...present, ...excused])].filter(Boolean).sort(compareClasses);

  const rows = new Map<string, Seat[]>();
  for (const clazz of classes) {
    const grade = gradeOf(clazz);
    const status: SeatStatus = signedIn.has(clazz) ? 'present' : away.has(clazz) ? 'excused' : 'pending';
    if (!rows.has(grade)) rows.set(grade, []);
    rows.get(grade)!.push({ clazz, status });
  }

  return ['1', '2', '3', 'other'].flatMap((grade) => {
    const seats = rows.get(grade);
    return seats ? [{ grade, label: GRADE_LABELS[grade]!, seats }] : [];
  });
}
