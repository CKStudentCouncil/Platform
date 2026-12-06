import { Timestamp } from 'firebase/firestore';
import type * as FirestoreModule from 'firebase/firestore';
import type * as VuefireModule from 'vuefire';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firestore = vi.hoisted(() => ({ getDocs: vi.fn() }));
vi.mock('firebase/firestore', async (importOriginal) => {
  const collectionRef = (path: string) => ({
    path,
    withConverter() {
      return this;
    },
  });
  return {
    ...(await importOriginal<typeof FirestoreModule>()),
    collection: vi.fn((_db: unknown, ...segments: string[]) => collectionRef(segments.join('/'))),
    query: vi.fn(() => ({})),
    where: vi.fn(),
    orderBy: vi.fn(),
    getDocs: firestore.getDocs,
  };
});
vi.mock('vuefire', async (importOriginal) => ({ ...(await importOriginal<typeof VuefireModule>()), useFirestore: () => ({}) }));

import { getCurrentReign } from 'app/shared/utils';
import { getMeetingsOfCurrentReign, getScheduledAbsences, invalidateMeetingReportCaches, meetingConverter } from './meeting';

const snapshotOf = (data: Record<string, unknown> | undefined) => ({ id: 'm1', exists: () => data !== undefined, data: () => data });
const read = (data: Record<string, unknown> | undefined) => meetingConverter.fromFirestore(snapshotOf(data) as never);

describe('meetingConverter', () => {
  it('stores start and stop as timestamps', () => {
    const start = new Date('2026-03-01T08:00:00Z');
    const stop = new Date('2026-03-01T10:00:00Z');
    const out = meetingConverter.toFirestore({ name: '79-1 第一次班代大會', start, stop } as never) as Record<string, Timestamp>;
    expect(out.start).toBeInstanceOf(Timestamp);
    expect(out.start?.toMillis()).toBe(start.getTime());
    expect(out.stop?.toMillis()).toBe(stop.getTime());
  });

  it('leaves out a stop that was never set', () => {
    const out = meetingConverter.toFirestore({ name: 'x', start: new Date() } as never) as Record<string, unknown>;
    expect(out.stop).toBeUndefined();
  });

  it('reads timestamps back as dates, and a meeting without absentClasses as having none', () => {
    const meeting = read({ name: 'x', start: Timestamp.fromMillis(1_000_000), stop: Timestamp.fromMillis(2_000_000) });
    expect(meeting?.start).toEqual(new Date(1_000_000));
    expect(meeting?.stop).toEqual(new Date(2_000_000));
    expect(meeting?.absentClasses).toEqual([]);
    expect(meeting?.id).toBe('m1');
  });

  it('keeps the absentClasses a meeting has', () => {
    expect(read({ name: 'x', start: Timestamp.fromMillis(0), absentClasses: ['101'] })?.absentClasses).toEqual(['101']);
  });

  it('is null for a document that does not exist', () => {
    expect(read(undefined)).toBeNull();
  });
});

describe('one-time reads for the attendance reports', () => {
  const snapshot = (...entries: { id: string; data: unknown }[]) => ({ docs: entries.map((entry) => ({ id: entry.id, data: () => entry.data })) });
  const meeting = (name: string) => ({ name, start: new Date(0) });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 1));
    invalidateMeetingReportCaches();
    firestore.getDocs.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('getMeetingsOfCurrentReign', () => {
    it('reads once and shares it between callers, who each get their own array', async () => {
      firestore.getDocs.mockResolvedValue(snapshot({ id: 'a', data: meeting('甲') }, { id: 'b', data: meeting('乙') }));
      const first = await getMeetingsOfCurrentReign();
      const second = await getMeetingsOfCurrentReign();
      expect(firestore.getDocs).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
      expect(second).not.toBe(first);
    });

    it('skips documents the converter returned nothing for', async () => {
      firestore.getDocs.mockResolvedValue(snapshot({ id: 'a', data: meeting('甲') }, { id: 'b', data: null }));
      expect(await getMeetingsOfCurrentReign()).toHaveLength(1);
    });

    it('reads again on request, and when asked after the cache expires', async () => {
      firestore.getDocs.mockResolvedValue(snapshot());
      await getMeetingsOfCurrentReign();
      await getMeetingsOfCurrentReign({ fresh: true });
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(2 * 60 * 1000 - 1);
      await getMeetingsOfCurrentReign();
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1);
      await getMeetingsOfCurrentReign();
      expect(firestore.getDocs).toHaveBeenCalledTimes(3);
    });

    it('reads again after the caches are invalidated', async () => {
      firestore.getDocs.mockResolvedValue(snapshot());
      await getMeetingsOfCurrentReign();
      invalidateMeetingReportCaches();
      await getMeetingsOfCurrentReign();
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);
    });

    it('does not remember a failed read', async () => {
      firestore.getDocs.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(snapshot({ id: 'a', data: meeting('甲') }));
      await expect(getMeetingsOfCurrentReign()).rejects.toThrow('offline');
      expect(await getMeetingsOfCurrentReign()).toHaveLength(1);
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);
    });

    it('reads again when the reign has moved on', async () => {
      firestore.getDocs.mockResolvedValue(snapshot());
      await getMeetingsOfCurrentReign();
      const reign = getCurrentReign();
      vi.setSystemTime(new Date(2026, 7, 15));
      expect(getCurrentReign()).not.toBe(reign);
      await getMeetingsOfCurrentReign();
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);
    });
  });

  describe('getScheduledAbsences', () => {
    const absence = { reason: '校外教學', scheduledAt: Timestamp.fromMillis(0) };

    it('maps the absences of a meeting by class', async () => {
      firestore.getDocs.mockResolvedValue(snapshot({ id: '101', data: absence }));
      const absences = await getScheduledAbsences('m1');
      expect([...absences.keys()]).toEqual(['101']);
      expect(absences.get('101')).toEqual(absence);
    });

    it('keeps each meeting apart, and reads each once', async () => {
      firestore.getDocs.mockResolvedValue(snapshot());
      await getScheduledAbsences('m1');
      await getScheduledAbsences('m1');
      await getScheduledAbsences('m2');
      expect(firestore.getDocs).toHaveBeenCalledTimes(2);
    });

    it('hands out copies, so a caller cannot edit what the others see', async () => {
      firestore.getDocs.mockResolvedValue(snapshot({ id: '101', data: absence }));
      const first = await getScheduledAbsences('m1');
      first.delete('101');
      expect((await getScheduledAbsences('m1')).has('101')).toBe(true);
    });

    it('reads again on request or after invalidation, and forgets a failure', async () => {
      firestore.getDocs.mockResolvedValue(snapshot());
      await getScheduledAbsences('m1');
      await getScheduledAbsences('m1', { fresh: true });
      invalidateMeetingReportCaches();
      await getScheduledAbsences('m1');
      expect(firestore.getDocs).toHaveBeenCalledTimes(3);

      invalidateMeetingReportCaches();
      firestore.getDocs.mockReset();
      firestore.getDocs.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(snapshot());
      await expect(getScheduledAbsences('m1')).rejects.toThrow('offline');
      await expect(getScheduledAbsences('m1')).resolves.toBeInstanceOf(Map);
    });
  });
});
