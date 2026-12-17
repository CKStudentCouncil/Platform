import { nextTick, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({ addBreadcrumb: vi.fn(), captureException: vi.fn() }));
vi.mock('@sentry/vue', () => sentry);

import { guardListener, isMissingDocument, isOffline, isRulesDenial, reportListenerError } from './firestore-errors';

const firestoreError = (code: string) => Object.assign(new Error(`Firestore: ${code}`), { code });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('isRulesDenial', () => {
  it.each(['permission-denied', 'unauthenticated'])('is true for %s', (code) => {
    expect(isRulesDenial(firestoreError(code))).toBe(true);
  });

  it.each([firestoreError('not-found'), firestoreError('unavailable'), new Error('plain'), null, undefined, 'permission-denied'])(
    'is false for %o',
    (value) => {
      expect(isRulesDenial(value)).toBe(false);
    },
  );
});

describe('isMissingDocument', () => {
  it('is true only for not-found', () => {
    expect(isMissingDocument(firestoreError('not-found'))).toBe(true);
    expect(isMissingDocument(firestoreError('permission-denied'))).toBe(false);
    expect(isMissingDocument(undefined)).toBe(false);
  });
});

describe('isOffline', () => {
  it('is true only for unavailable', () => {
    expect(isOffline(firestoreError('unavailable'))).toBe(true);
    expect(isOffline(firestoreError('internal'))).toBe(false);
    expect(isOffline(new Error('Failed to get document because the client is offline.'))).toBe(false);
    expect(isOffline(undefined)).toBe(false);
  });
});

describe('reportListenerError', () => {
  it('records a rules denial as a breadcrumb and nothing more', () => {
    reportListenerError(firestoreError('permission-denied'), 'getMeeting');
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'firestore', message: 'Listener "getMeeting" denied (permission-denied)' }),
    );
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('records an offline read as a breadcrumb and nothing more', () => {
    reportListenerError(firestoreError('unavailable'), 'ScheduleAbsencePage meeting');
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'firestore', message: 'Listener "ScheduleAbsencePage meeting" offline (unavailable)' }),
    );
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports any other failure as an exception that names the listener', () => {
    const error = firestoreError('internal');
    reportListenerError(error, 'getMeeting');
    expect(sentry.captureException).toHaveBeenCalledWith(error, { tags: { handled: 'true' }, extra: { listener: 'getMeeting' } });
    expect(sentry.addBreadcrumb).not.toHaveBeenCalled();
  });
});

describe('guardListener', () => {
  const flush = async () => {
    await nextTick();
    await Promise.resolve();
    await Promise.resolve();
  };

  it('hands the binding straight back', () => {
    const source = { promise: ref(Promise.resolve()), data: [1] };
    expect(guardListener(source, 'x')).toBe(source);
  });

  it('observes a rejected listener, so it never becomes an unhandled rejection', async () => {
    const error = firestoreError('permission-denied');
    guardListener({ promise: ref(Promise.reject(error)) }, 'getMeeting');
    await flush();
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('observes the new promise when the listener is rebound', async () => {
    const promise = ref<Promise<unknown>>(Promise.resolve());
    guardListener({ promise }, 'getMeeting');
    promise.value = Promise.reject(firestoreError('internal'));
    await flush();
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('is quiet while a listener succeeds, and while none is bound yet', async () => {
    guardListener({ promise: ref(Promise.resolve()) }, 'ok');
    guardListener({ promise: ref(undefined as unknown as Promise<unknown>) }, 'unbound');
    await flush();
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sentry.addBreadcrumb).not.toHaveBeenCalled();
  });
});
