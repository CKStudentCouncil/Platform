import type { ErrorEvent } from '@sentry/vue';
import { describe, expect, it } from 'vitest';
import { isUnhandledTransportFailure } from './network-errors';

const UNHANDLED = 'auto.browser.global_handlers.onunhandledrejection';

function event(...exceptions: { value?: string; mechanism?: string }[]): ErrorEvent {
  return {
    type: undefined,
    exception: {
      values: exceptions.map(({ value, mechanism }) => ({ value, mechanism: mechanism ? { type: mechanism, handled: false } : undefined })),
    },
  } as ErrorEvent;
}

describe('isUnhandledTransportFailure', () => {
  it.each([
    'Load failed',
    'Failed to fetch',
    'NetworkError when attempting to fetch resource.',
    'Fetch is aborted',
    'The user aborted a request.',
    'The operation was aborted.',
    'AbortError: The operation was aborted.',
    'signal is aborted without reason',
    'Aborted',
    'AbortError: AbortError',
    'UnknownError: Database deleted by request of the user',
    'Installations: Could not process request. Application offline. (installations/app-offline).',
  ])('drops an unhandled rejection that says only "%s"', (message) => {
    expect(isUnhandledTransportFailure(event({ value: message, mechanism: UNHANDLED }))).toBe(true);
  });

  it('also recognises the web worker flavour of the mechanism', () => {
    expect(isUnhandledTransportFailure(event({ value: 'Failed to fetch', mechanism: 'auto.browser.web_worker.onunhandledrejection' }))).toBe(true);
  });

  it('keeps the same message when the app caught and reported it itself', () => {
    expect(isUnhandledTransportFailure(event({ value: 'Failed to fetch', mechanism: 'generic' }))).toBe(false);
    expect(isUnhandledTransportFailure(event({ value: 'Failed to fetch' }))).toBe(false);
  });

  it.each([
    'Failed to fetch https://example.com/api: 500',
    'Something went wrong: Failed to fetch',
    'AbortError: a real abort with a reason',
    'TypeError: x is not a function',
    'Installations: Could not process request. Server returned 500. (installations/request-failed).',
    '',
  ])('keeps an unhandled rejection that says "%s"', (message) => {
    expect(isUnhandledTransportFailure(event({ value: message, mechanism: UNHANDLED }))).toBe(false);
  });

  it('needs the mechanism and the message on the same exception', () => {
    expect(isUnhandledTransportFailure(event({ value: 'Failed to fetch', mechanism: 'generic' }, { value: 'Outer', mechanism: UNHANDLED }))).toBe(
      false,
    );
    expect(isUnhandledTransportFailure(event({ value: 'Outer', mechanism: 'generic' }, { value: 'Failed to fetch', mechanism: UNHANDLED }))).toBe(
      true,
    );
  });

  it('copes with an event that has no exception', () => {
    expect(isUnhandledTransportFailure({} as ErrorEvent)).toBe(false);
    expect(isUnhandledTransportFailure({ exception: {} } as ErrorEvent)).toBe(false);
  });
});
