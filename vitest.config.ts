import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Two projects, run on their own because the second needs `firebase/functions/node_modules`:
 *  - `app`: the SPA's logic and components, and `shared/`, under a DOM (`yarn test`);
 *  - `functions`: the Cloud Functions' pure logic, under Node (`yarn test:functions`).
 * The callables themselves run against the emulators; see `firebase/tests`.
 */
export default defineConfig({
  plugins: [
    // Quasar's components are registered by its own build plugin, which tests do not load: render
    // `<q-*>` tags as plain elements so a component test can look at their attributes.
    vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('q-') } } }),
  ],
  resolve: {
    // Mirrors `build.alias` in quasar.config.ts, so keep the two in step.
    alias: {
      app: fromRoot('.'),
      src: fromRoot('./src'),
      boot: fromRoot('./src/boot'),
      components: fromRoot('./src/components'),
      layouts: fromRoot('./src/layouts'),
      pages: fromRoot('./src/pages'),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          environment: 'happy-dom',
          include: ['src/**/*.test.ts', 'shared/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'functions',
          environment: 'node',
          include: ['firebase/functions/src/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      // What the `app` project exercises. The functions are covered by their own unit tests and by the emulator tests,
      // which run in other processes and are not measured here.
      include: ['src/lib/**/*.ts', 'src/router/routes.ts', 'shared/**/*.ts'],
      exclude: ['**/*.test.ts'],
    },
  },
});
