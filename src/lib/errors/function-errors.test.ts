import { describe, expect, it } from 'vitest';
import { CALLABLE_TRANSPORT_FAILURE_HINT, isCallableTransportFailure, UPLOAD_ATTACHMENT_TIMEOUT_MS } from './function-errors';

describe('isCallableTransportFailure', () => {
  it('matches the SDK saying the request never got an answer', () => {
    expect(isCallableTransportFailure({ code: 'functions/internal', message: 'internal [0]' })).toBe(true);
  });

  it("matches the SDK's own 70 s timer, which says nothing about the server", () => {
    expect(isCallableTransportFailure({ code: 'functions/deadline-exceeded', message: 'deadline-exceeded' })).toBe(true);
  });

  it.each([
    ['a backend failure that did reply', { code: 'functions/internal', message: 'internal [500]' }],
    ['a real 504 from the server', { code: 'functions/deadline-exceeded', message: 'deadline-exceeded [504]' }],
    ['a permission error', { code: 'functions/permission-denied', message: 'permission-denied [403]' }],
    ['the right message under another code', { code: 'functions/unknown', message: 'internal [0]' }],
    ['the right code with another message', { code: 'functions/internal', message: 'Something broke' }],
    ['an error without a code', { message: 'internal [0]' }],
    ['a plain Error', new Error('internal [0]')],
  ])('does not match %s', (_label, error) => {
    expect(isCallableTransportFailure(error)).toBe(false);
  });

  it.each([null, undefined, 'internal [0]', 0, true])('does not match %o', (value) => {
    expect(isCallableTransportFailure(value)).toBe(false);
  });
});

describe('constants', () => {
  it('waits longer for an upload than the 120 s the server allows itself', () => {
    expect(UPLOAD_ATTACHMENT_TIMEOUT_MS).toBeGreaterThan(120_000);
  });

  it('gives the user something to try', () => {
    expect(CALLABLE_TRANSPORT_FAILURE_HINT).not.toBe('');
  });
});
