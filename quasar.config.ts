// Configuration for the app (SPA mode only)
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-file

import { defineConfig } from '#q-app';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// Source map upload is a CI-only concern, so it is configured entirely from the
// environment. When any of these is missing — every local `quasar build`, and
// PR builds, which are never deployed — the plugin is left out and the build
// stays offline.
const sentryOrg = process.env.SENTRY_ORG;
const sentryProject = process.env.SENTRY_PROJECT;
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const uploadSourceMaps = Boolean(sentryOrg && sentryProject && sentryAuthToken);

export default defineConfig((ctx) => {
  return {
    // app boot files (/src/boot)
    // https://v2.quasar.dev/quasar-cli-vite/boot-files
    boot: ['sentry', 'vuefire'],

    css: ['app.scss'],

    // Text uses the system's own Chinese and Latin fonts (see `--font-ui`), so no Roboto here.
    extras: ['material-icons'],

    build: {
      // @quasar/app-vite v3 ships only '@' -> /src and '#q-app'; it dropped the
      // v2 folder aliases the codebase imports through ('app/…', 'src/…',
      // 'boot/…', 'components/…', 'layouts/…', 'pages/…'). Re-declare them here.
      // `vitest.config.ts` mirrors this list, so keep the two in step.
      alias: {
        app: ctx.appPaths.appDir,
        src: ctx.appPaths.srcDir,
        boot: ctx.appPaths.resolve.src('boot'),
        components: ctx.appPaths.resolve.src('components'),
        layouts: ctx.appPaths.resolve.src('layouts'),
        pages: ctx.appPaths.resolve.src('pages'),
      },

      target: {
        browser: ['es2022', 'firefox115', 'chrome115', 'safari14'],
        node: 'node22',
      },

      typescript: {
        strict: true,
        vueShim: true,
        extendTsConfig(tsConfig) {
          tsConfig.exclude!.push('./../firebase');
          tsConfig.compilerOptions!.allowImportingTsExtensions = true;
        },
      },

      vueRouterMode: 'history',

      // Vite ships a polyfill for `<link rel=modulepreload>` aimed at browsers
      // that do not support the hint — Safari below 17, which is a good share of
      // the phones this runs on. The polyfill warms each link with a bare
      // `fetch()` and attaches nothing to the promise, so any asset request that
      // fails — a deploy rotated the hashes, the phone lost signal mid-load —
      // becomes an unhandled rejection raised from inside Vite's own runtime.
      // There is no seam to catch it from: no `vite:preloadError`, no importer,
      // on Safari not even a message beyond `TypeError: Load failed`.
      //
      // Turning it off costs close to nothing. Vite's preloader then emits
      // `<link rel=preload as=script>` on exactly the browsers that lacked
      // `modulepreload`, which preloads the same chunks under the browser's own
      // error handling; only the static hints in index.html go unused there, and
      // those chunks are still fetched by the module graph a moment later.
      extendViteConf(viteConf) {
        viteConf.build ??= {};
        viteConf.build.modulePreload = { polyfill: false };
      },

      // Needed for readable stack traces in Sentry. 'hidden' emits the .map
      // files without adding a `sourceMappingURL` comment to the bundles:
      // sentryVitePlugin matches them via the debug IDs it injects into both,
      // then deletes them after upload. Nothing points browsers at a map even
      // if an upload is ever skipped.
      sourcemap: 'hidden',

      vitePlugins: [
        // sentryVitePlugin() returns several plugins, so spread its result.
        ...(uploadSourceMaps
          ? sentryVitePlugin({
              org: sentryOrg!,
              project: sentryProject!,
              authToken: sentryAuthToken!,
              sourcemaps: {
                filesToDeleteAfterUpload: ['./dist/**/*.js.map'],
              },
              // Without a handler the plugin rethrows and fails the build. A
              // rotated or expired token should not be able to block a deploy;
              // we just lose un-minified stack traces for that release.
              errorHandler: (err) => {
                console.warn('[sentry] source map upload failed:', err.message);
              },
            })
          : []),
        [
          'vite-plugin-checker',
          {
            vueTsc: true,
          },
          { server: false },
        ],
        [
          'vite-plugin-eslint2',
          {
            lintInWorker: true,
            lintOnStart: true,
            include: ['src/**/*.{ts,js,mjs,cjs,vue}', 'quasar.config.ts', 'eslint.config.js'],
          },
          { server: true, client: false },
        ],
      ],
    },

    devServer: {
      open: true, // opens browser window automatically
    },

    framework: {
      // Follow the system's light or dark setting; there is deliberately no switch in the app.
      config: { dark: 'auto' },
      lang: 'zh-TW', // Quasar language pack
      plugins: ['Loading', 'Notify', 'Dialog'],
    },

    animations: [],
  };
});
