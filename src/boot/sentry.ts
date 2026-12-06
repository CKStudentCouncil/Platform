import { defineBoot } from '#q-app';
import * as Sentry from '@sentry/vue';
import { SENTRY_DSN } from 'app/shared/constants';
import { isChunkLoadError, isReloadingForNewVersion } from 'src/lib/errors/chunk-errors';
import { isUnhandledTransportFailure } from 'src/lib/errors/network-errors';

const isDev = import.meta.env.DEV;

// "async" is optional;
// more info on params: https://v2.quasar.dev/quasar-cli/boot-files
export default defineBoot(({ app, router }) => {
  Sentry.init({
    app,
    dsn: SENTRY_DSN,

    // Don't ship local development noise to the shared project. Flip this to
    // `true` temporarily when you need to verify the integration locally.
    enabled: !isDev,
    environment: isDev ? 'development' : 'production',

    // The release is injected at build time by @sentry/vite-plugin (see
    // quasar.config.ts), which uploads the matching source maps under the same
    // name so stack traces are un-minified in the Sentry UI.

    integrations: [
      Sentry.vueIntegration({
        // The platform renders student names, school numbers and class data;
        // keep component props out of the payload.
        attachProps: false,
      }),
      Sentry.browserTracingIntegration({ router }),
      Sentry.replayIntegration({
        // Same reasoning as `attachProps` above — replays are structural only.
        maskAllText: true,
        blockAllMedia: true,
      }),
    ],

    // One trace in four: enough to see which routes are slow without sending a trace for every page load.
    tracesSampleRate: 0.25,
    // `tracePropagationTargets` is intentionally left at its same-origin
    // default. Firebase endpoints (Firestore, Storage, Cloud Functions) reject
    // the `sentry-trace`/`baggage` headers during CORS preflight, so adding
    // them here would break every call the app makes.

    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,

    // Do not attach IP addresses / cookies. User context is set explicitly in
    // `src/lib/auth.ts` once Firebase auth resolves. (`sendDefaultPii` was
    // replaced by `dataCollection` in @sentry/vue v11.)
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
    },

    beforeSend(event, hint) {
      // A missing chunk means the tab is running against a deploy that no
      // longer exists. `src/lib/errors/chunk-errors.ts` reloads it, so by the time
      // anyone reads the issue the condition is gone and there is nothing to
      // fix. Keep it as a breadcrumb-level signal instead: if the reload guard
      // ever fails to recover, the user-visible symptom shows up as a
      // different error.
      if (isChunkLoadError(hint?.originalException) || isChunkLoadError(event.exception?.values?.[0]?.value)) {
        return null;
      }

      // Once that reload is under way, everything still running in this tab is
      // running against a module graph that is half gone, and failing for that
      // reason rather than on its own merits. Those knock-on errors are worth
      // less than nothing: they are unreproducible, they are already fixed by
      // the reload in progress, and they group under whatever wording the
      // framework that tripped over the hole happens to use.
      if (isReloadingForNewVersion()) {
        return null;
      }

      // A long-poll the phone's network dropped, that nothing was awaiting.
      // See `src/lib/errors/network-errors.ts`.
      if (isUnhandledTransportFailure(event)) {
        return null;
      }

      return event;
    },
  });
});
