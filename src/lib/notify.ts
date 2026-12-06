import { Notify } from 'quasar';
import { event } from 'vue-gtag';
import * as Sentry from '@sentry/vue';
import type { AgendaProposal } from 'src/lib/models/agenda';
import { CALLABLE_TRANSPORT_FAILURE_HINT, isCallableTransportFailure } from 'src/lib/errors/function-errors';

export function notifySuccess(message: string): void {
  Notify.create({
    message,
    color: 'positive',
    icon: 'check_circle',
    position: 'top',
  });
}

export interface NotifyErrorOptions {
  /**
   * Whether this failure is worth a Sentry issue. Defaults to `true`.
   *
   * Pass `false` for failures the app cannot fix in code — a dropped mobile
   * connection, a blocked popup, an account the Firebase project declines.
   * The user still gets the notification and the event still lands as a
   * breadcrumb, so it shows up as context underneath a later real failure
   * instead of drowning it out with its own issue.
   */
  report?: boolean;
}

export function notifyError(message: string, exception?: any, options?: NotifyErrorOptions): void {
  // A callable that got no reply is never ours to fix and says nothing about
  // what failed; see `src/lib/errors/function-errors.ts`. Tell the user what to try, and
  // keep it out of Sentry no matter what the caller asked for.
  const noReply = isCallableTransportFailure(exception);
  Notify.create({
    message: noReply ? `${message}：${CALLABLE_TRANSPORT_FAILURE_HINT}` : message,
    color: 'negative',
    icon: 'report_problem',
    position: 'top',
  });
  if (exception) {
    console.error(exception);
    event('exception', {
      description: message + ': ' + exception?.message,
      stack: exception?.stack,
      fatal: false,
    });
    if (noReply || options?.report === false) {
      Sentry.addBreadcrumb({
        category: 'expected-failure',
        level: 'warning',
        message,
        data: { code: exception?.code, error: exception?.message },
      });
      return;
    }
    // Every caught failure in the app funnels through here, so this is the
    // single place that needs to forward to Sentry. The notification text is
    // attached as context — it says what the user was told went wrong, which
    // the raw exception usually doesn't.
    Sentry.captureException(exception, {
      tags: { handled: 'true' },
      extra: { notification: message },
    });
  }
}

/** Tells the host which classes asked to speak since the last snapshot of the proposal. */
export function notifySpeakRequests(prop?: AgendaProposal, prevProp?: AgendaProposal): void {
  if (prop && prevProp) {
    for (const speakRequest of prop.speakRequests) {
      if (!prevProp.speakRequests.includes(speakRequest)) {
        Notify.create({
          message: `${speakRequest} 班代請求發言`,
          color: 'positive',
        });
      }
    }
  }
}
