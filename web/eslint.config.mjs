import path from 'node:path';
import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

// Type-aware linting: typescript-eslint's strict and stylistic presets plus the Svelte plugin, eslint-config-prettier
// last. Violations that existed when the presets were switched on are recorded in eslint-suppressions.json: they
// don't fail `npm run lint`, but any new one does. Rewritten code sheds its entries; drop them with
// `npx eslint . --prune-suppressions`. Never add entries by hand.
export default defineConfig(
  includeIgnoreFile(path.resolve(import.meta.dirname, '.gitignore')),
  js.configs.recommended,
  ts.configs.strictTypeChecked,
  ts.configs.stylisticTypeChecked,
  svelte.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // TypeScript checks undefined names; typescript-eslint recommends turning no-undef off.
      'no-undef': 'off',
      // An event handler may be an arrow shorthand that returns void (`onclick={() => favourites.toggle(id)}`).
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: { parserOptions: { extraFileExtensions: ['.svelte'], parser: ts.parser } },
  },
  {
    rules: {
      // The site lives at the root of its host: there is no base path for resolve() to add.
      'svelte/no-navigation-without-resolve': 'off',
      // No raw HTML anywhere: every text is escaped by the template.
      'svelte/no-at-html-tags': 'error',
    },
  },
  svelte.configs.prettier,
  eslintConfigPrettier,
);
