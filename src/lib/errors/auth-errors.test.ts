import { describe, expect, it } from 'vitest';
import { authErrorCode, describeAuthError, isCancelledByUser, shouldRetryWithRedirect } from './auth-errors';

const failure = (code: string) => ({ code, message: `Firebase: Error (${code}).` });

describe('authErrorCode', () => {
  it('reads the code of a Firebase error', () => {
    expect(authErrorCode(failure('auth/popup-blocked'))).toBe('auth/popup-blocked');
  });

  it.each([null, undefined, 'auth/popup-blocked', 7, {}, { code: 7 }, new Error('plain')])('is null for %o', (value) => {
    expect(authErrorCode(value)).toBeNull();
  });
});

describe('shouldRetryWithRedirect', () => {
  it.each(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'])(
    'retries %s with a redirect',
    (code) => {
      expect(shouldRetryWithRedirect(failure(code))).toBe(true);
    },
  );

  it.each(['auth/network-request-failed', 'auth/popup-closed-by-user', 'auth/invalid-credential'])('does not retry %s', (code) => {
    expect(shouldRetryWithRedirect(failure(code))).toBe(false);
  });

  it('does not retry something that is not a Firebase error', () => {
    expect(shouldRetryWithRedirect(new Error('boom'))).toBe(false);
    expect(shouldRetryWithRedirect(undefined)).toBe(false);
  });
});

describe('isCancelledByUser', () => {
  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])('treats %s as the user backing out', (code) => {
    expect(isCancelledByUser(failure(code))).toBe(true);
  });

  it('does not treat a blocked popup as the user backing out', () => {
    expect(isCancelledByUser(failure('auth/popup-blocked'))).toBe(false);
    expect(isCancelledByUser(null)).toBe(false);
  });
});

describe('describeAuthError', () => {
  it.each([
    'auth/network-request-failed',
    'auth/internal-error',
    'auth/timeout',
    'auth/too-many-requests',
    'auth/admin-restricted-operation',
    'auth/user-disabled',
    'auth/popup-blocked',
    'auth/operation-not-supported-in-this-environment',
    'auth/web-storage-unsupported',
    'auth/invalid-credential',
    'auth/invalid-email',
    'auth/user-not-found',
    'auth/wrong-password',
  ])('explains %s and keeps it out of Sentry', (code) => {
    const description = describeAuthError(failure(code));
    expect(description.message).toMatch(/^登入失敗：.+/);
    expect(description.report).toBe(false);
  });

  it('reports an unauthorised domain, which is a deployment mistake', () => {
    expect(describeAuthError(failure('auth/unauthorized-domain'))).toEqual({ message: '登入失敗：此網域未被授權登入', report: true });
  });

  it('keeps the plain message, and reports, for anything it does not recognise', () => {
    expect(describeAuthError(failure('auth/something-new'))).toEqual({ message: '登入失敗', report: true });
    expect(describeAuthError(new Error('boom'))).toEqual({ message: '登入失敗', report: true });
    expect(describeAuthError(undefined)).toEqual({ message: '登入失敗', report: true });
  });

  it('does not mistake an inherited property for a known code', () => {
    expect(describeAuthError({ code: 'constructor' })).toEqual({ message: '登入失敗', report: true });
  });
});
