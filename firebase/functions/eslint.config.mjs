import globals from 'globals';
import pluginJs from '@eslint/js';
import * as importPlugin from 'eslint-plugin-import';
import tseslint from 'typescript-eslint';

/** @type {import('eslint').Linter.Config[]} */
export default [
  { files: ['**/*.{js,mjs,cjs,ts}'] },
  { languageOptions: { globals: globals.node } },
  pluginJs.configs.recommended,
  importPlugin.flatConfigs?.errors,
  importPlugin.flatConfigs?.warnings,
  importPlugin.flatConfigs?.typescript,
  ...tseslint.configs.recommended,
  {
    rules: {
      // `avoidEscape`: Prettier writes a string that contains a single quote in double quotes, so the two agree.
      'quotes': ['error', 'single', { avoidEscape: true }],
      'import/no-unresolved': 'off',
      // Layout is Prettier's job (see the root .prettierrc); an `indent` rule only fights it.
    }
  },
  {
    ignores: [
      'lib/', // Ignore built files.
      'generated/', // Ignore generated files.
    ],
  },
];
