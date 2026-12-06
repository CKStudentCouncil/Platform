# CK Student Council Legislative Platform (cksc-platform)

A legislative platform for the CK Student Council: punch-in for meetings, agenda and voting, proposals and co-signing, attendance reports, and hand-off to the law site.

Quasar 2 / Vue 3 / TypeScript single-page app, on Firebase (Auth, Firestore and Cloud Functions v2, region `asia-east1`), with Sentry for error reporting. The interface is in Traditional Chinese.

## Getting started

Needs Node 24 and Yarn 1. The app and the Cloud Functions are separate packages, each with its own lockfile.

```bash
yarn                                  # the app
yarn --cwd firebase/functions         # the Cloud Functions (only needed to build, test or deploy them)
yarn dev                              # dev server with hot reload
```

## Scripts

| Command | What it does |
| --- | --- |
| `yarn dev` | Start the app in development mode. |
| `yarn build` | Production build into `dist/spa`. |
| `yarn lint` | ESLint over `src`. |
| `yarn typecheck` | `vue-tsc` over the app, `shared/` and the tests. |
| `yarn typecheck:functions` | `tsc` over the Cloud Functions, tests included. |
| `yarn test` | Unit tests for the app and `shared/` (Vitest, in a DOM). |
| `yarn test:watch` | The same, re-running on change. |
| `yarn test:coverage` | The same, with a coverage summary and `coverage/lcov.info`. |
| `yarn test:functions` | Unit tests for the Cloud Functions' pure logic (Vitest, in Node). |
| `yarn test:emulators` | Builds the functions, then runs the callable and Firestore-rules tests against the emulators. |
| `yarn verify` | Everything above except the emulator tests: lint, both type checks, both unit test suites, build. |
| `yarn format` | Prettier over the whole repo. |

`yarn test:emulators` needs the [Firebase CLI](https://firebase.google.com/docs/cli) and Java 21 or newer. It uses `firebase/firebase.test.json`, whose ports differ from the defaults, so it can run while your own emulators are up. `yarn test:rules` and `yarn test:security-callables` run one of its two suites each, on the default ports.

## Project layout

```
src/
  boot/            Sentry and Firebase (VueFire, Analytics, callable functions) start-up
  layouts/         MainLayout: header, drawer and the auth listener, kept mounted between pages
  router/          routes.ts: every page sits in one MainLayout record; the 404 sits outside it
  pages/           One component per route, grouped by who uses it:
    attendee/        punch in, scheduled absence, a meeting as seen by an attendee
    propose/         filing and co-signing proposals
    host/            running a meeting: sign-in, agenda, proposals, votes, the projector view
    mgmt/            accounts, meetings, agendas, submitted proposals, tools, attendance reports
  components/      Shared pieces (tab bars, attachment list and preview, dialogs, QR code)
  lib/             Everything that is not a component or a page:
    auth.ts          signed-in user, claims, roles, cached account list
    attendance.ts    how attendance is counted (pure)
    voting.ts        quorum and vote thresholds (pure)
    *-export.ts      HTML and law-site documents drafted from meetings and votes
    notify.ts        toasts, and the one place caught errors are forwarded to Sentry
    errors/          recognising failures that are not bugs (stale deploys, dropped connections, ...)
    models/          Firestore documents: their types, converters and queries
shared/            Code and constants the app and the Cloud Functions both import
firebase/
  firestore.rules  Security rules
  functions/src/   Cloud Functions: accounts, registration, check-in, absences, votes, proposals, attachments
  tests/           Emulator tests: security rules and callables
```

Imports use the Quasar aliases (`src/…`, `pages/…`, `components/…`, `boot/…`, `layouts/…`) and `app/shared/…`. Vitest repeats them in `vitest.config.ts`; keep that list in step with `build.alias` in `quasar.config.ts`.

## Testing

- **Unit tests** sit next to the code they cover as `*.test.ts`. `src/lib` holds the rules that matter (attendance, voting, error classification, converters), so most of the tests are there. Components are mounted with Quasar's tags rendered as plain elements.
- `src/imports.test.ts` checks that every import of a file in this repository resolves. `vue-tsc` types every `.vue` import through a shim, so a page that was renamed or moved is not reported by `yarn typecheck`; this finds it without a build.
- **Emulator tests** (`firebase/tests`) call the compiled functions through the Admin SDK against the Auth and Firestore emulators, and exercise `firestore.rules` over HTTP. They need `firebase/functions` built first, which `yarn test:emulators` does.
- CI (`.github/workflows/ci.yml`) runs all of this on every pull request and on pushes to `main`.

## Roles

`shared/models.ts` defines the roles: Admin, Chair, Vice Chair, Secretary, Class Representative, Other Department, and Anonymous (a signed-in account without claims). A role is a custom claim on the account. The account functions will not hand out a role above the caller's own; only the root account (`ROOT_USER_ID`) is unbounded.

## Deploying

- **The app** is published to GitHub Pages by `pages-deploy-merge.yml` when `main` changes. Pull requests build a preview artifact but do not deploy it.
- **Cloud Functions** are deployed by hand: run the *Deploy Cloud Functions (manual)* workflow from the Actions tab.
- **Rules and indexes** are deployed from `firebase/` with the Firebase CLI: `firebase deploy --only firestore:rules,firestore:indexes`.

## Error monitoring (Sentry)

Runtime errors are reported to the [`cksc/platform`](https://cksc.sentry.io/projects/platform/)
Sentry project, with 25% of transactions sampled for tracing. Reporting is initialised in
`src/boot/sentry.ts` and is **disabled during `quasar dev`** so local work does not add
noise — flip `enabled` in that boot file if you need to verify it locally.

Everything the browser needs (the DSN) is committed in `shared/constants.ts`; it is
a public, write-only identifier, exactly like `FIREBASE_CONFIG`.

Uploading source maps, so stack traces are readable instead of minified, is a
CI-only step. `quasar.config.ts` enables it when all three of these are present in
the environment, and skips it silently otherwise:

| Name | Where it lives | Value |
| --- | --- | --- |
| `SENTRY_ORG` | GitHub repo **variable** | `cksc` |
| `SENTRY_PROJECT` | GitHub repo **variable** | `platform` |
| `SENTRY_AUTH_TOKEN` | GitHub repo **secret** | Org token with `project:releases` |

The deploy workflow (`pages-deploy-merge.yml`) passes all three. PR and CI builds
deliberately do not, since they are never deployed. To rotate the token, create a
new one under [Organization Auth Tokens](https://cksc.sentry.io/settings/auth-tokens/)
and update the repository secret — an invalid token only downgrades stack trace
quality, it will not fail the deploy.

## Deploying the meeting and proposal authorization changes

Use a maintenance window. Deploy the Firestore rules and indexes before migrating meetings so the previous recursive read rule cannot expose the new absence documents. Ordinary users regain access to each meeting once it has been migrated.

1. Deploy `firestore:rules,firestore:indexes` from `firebase/`. Wait for the new meeting indexes to finish building.
2. Build `firebase/functions` with `yarn build`. From that directory, run the migration with Application Default Credentials for the intended project:

   ```sh
   node lib/firebase/functions/src/scripts/migrate-meeting-access.js PROJECT_ID
   ```

   Each transaction moves one meeting's absence details to class-specific documents, preserves the attendance summary, and rotates its check-in code. The script can be rerun after interruption. Share fresh QR links for upcoming meetings.
3. Deploy the Cloud Functions and rebuild and publish the SPA. Existing proposal co-signatures remain in storage as historical data. The app displays verified endorsements only, so pending proposals need fresh co-signatures.

## Configuration

See [Configuring quasar.config.ts](https://v2.quasar.dev/quasar-cli-vite/quasar-config-file).
