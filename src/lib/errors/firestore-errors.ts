import { watchEffect } from 'vue';
import type { FirestoreError } from 'firebase/firestore';
import * as Sentry from '@sentry/vue';

/**
 * Firestore codes that mean "`firestore.rules` said no".
 *
 * These are a designed outcome of the rules rather than a malfunction: a
 * listener that is still attached while the user signs out, a token that is
 * mid-refresh, or a page opened by a role that is not allowed to read it all
 * produce one. They are worth a breadcrumb, but reporting them as exceptions
 * only buries the failures that do need a human.
 */
const RULES_DENIAL_CODES: readonly string[] = ['permission-denied', 'unauthenticated'];

function isFirestoreError(error: unknown): error is FirestoreError {
  return typeof error === 'object' && error !== null && typeof (error as FirestoreError).code === 'string';
}

/** Whether `error` is Firestore saying the security rules refused the request. */
export function isRulesDenial(error: unknown): error is FirestoreError {
  return isFirestoreError(error) && RULES_DENIAL_CODES.includes(error.code);
}

/**
 * Whether `error` is an `updateDoc()` aimed at a document that no longer exists.
 *
 * On a page that edits shared data this is what losing a race looks like: the
 * list on screen still showed a row that someone else deleted a moment earlier,
 * and the write that targeted it came back `not-found`. The page can say so and
 * carry on; it is not a malfunction.
 */
export function isMissingDocument(error: unknown): error is FirestoreError {
  return isFirestoreError(error) && error.code === 'not-found';
}

/**
 * Whether `error` is Firestore saying it could not reach the backend.
 *
 * A realtime listener never fails this way: it waits and reconnects on its
 * own. A one-shot read does, the moment the browser has no connection:
 * `getDoc()` rejects at once with `unavailable` and "Failed to get document
 * because the client is offline." The page tells the reader and they reload
 * once they are back online, so there is nothing in it for anyone to fix
 * (PLATFORM-Y: every request on the page had failed, Analytics' included).
 */
export function isOffline(error: unknown): error is FirestoreError {
  return isFirestoreError(error) && error.code === 'unavailable';
}

/**
 * Deal with a failure coming out of a realtime listener.
 *
 * Every listener needs one of these. Firestore surfaces a denied `onSnapshot`
 * as a rejected promise, and VueFire deliberately re-rejects the promise it
 * hands back (it records the reason on `.error` and then returns
 * `Promise.reject(reason)`), so a listener nobody catches becomes an
 * *unhandled* rejection. The browser then hands it to Sentry's
 * `onunhandledrejection` hook, which reports it with no stack trace beyond the
 * Firestore internals and no indication of which listener was at fault.
 *
 * @param context - which listener failed, e.g. `'MainLayout activeMeetings'`
 */
export function reportListenerError(error: unknown, context: string): void {
  if (isRulesDenial(error)) {
    console.warn(`[firestore] listener "${context}" was denied by the security rules (${error.code}).`);
    Sentry.addBreadcrumb({
      category: 'firestore',
      level: 'info',
      message: `Listener "${context}" denied (${error.code})`,
    });
    return;
  }
  if (isOffline(error)) {
    console.warn(`[firestore] listener "${context}" could not reach Firestore (${error.code}).`);
    Sentry.addBreadcrumb({
      category: 'firestore',
      level: 'warning',
      message: `Listener "${context}" offline (${error.code})`,
    });
    return;
  }
  console.error(`[firestore] listener "${context}" failed:`, error);
  Sentry.captureException(error, {
    tags: { handled: 'true' },
    extra: { listener: context },
  });
}

/**
 * The part of VueFire's `useDocument()` / `useCollection()` return value this
 * module touches. Kept structural so it works with both without pulling in
 * VueFire's internal `_RefFirestore` type.
 */
interface ListenerSource {
  readonly promise: { readonly value: Promise<unknown> };
}

/**
 * Attach a rejection handler to a VueFire binding and hand it straight back.
 *
 * Wrap every `useDocument()` / `useCollection()` call in this. It leaves the
 * binding — including its reactive `.error` — untouched for the caller; all it
 * does is make sure the rejection is observed, so a denied read no longer
 * escapes as an unhandled rejection. The handler is attached synchronously, and
 * re-attached whenever a reactive source rebinds the listener.
 *
 * Two details here are load-bearing and easy to undo by accident:
 *
 * `watchEffect`, with the promise read into a local rather than returned. Vue
 * runs a watcher's tracked function through `callWithAsyncErrorHandling`, which
 * looks at the *return value*: hand back a promise and Vue attaches its own
 * `.catch` and forwards the rejection to `app.config.errorHandler`. Returning
 * `source.promise.value` therefore reported every denied listener to Sentry a
 * second time — as an unhandled error against whichever component happened to
 * own the scope, carrying a `runtime-2` (watcher getter) hook and a stack made
 * entirely of Firestore internals — no matter how thoroughly we caught it here.
 *
 * `flush: 'sync'`, because VueFire swaps `promise.value` as part of rebinding.
 * Anything later than synchronous coalesces, and a promise that is both created
 * and replaced inside one tick is then never observed — which is precisely the
 * unhandled rejection this function exists to prevent.
 *
 * @param context - which listener this is, used when reporting
 */
export function guardListener<T extends ListenerSource>(source: T, context: string): T {
  watchEffect(
    () => {
      const promise = source.promise.value;
      if (promise) {
        void promise.catch((error: unknown) => {
          reportListenerError(error, context);
        });
      }
    },
    { flush: 'sync' },
  );
  return source;
}
