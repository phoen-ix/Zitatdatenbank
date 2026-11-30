import { defineConfig } from 'eslint/config';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

// Type-aware linting with typescript-eslint's strict and stylistic presets. The rule that matters most in Playwright
// code is no-floating-promises: an un-awaited action or expect passes while the test moves on without it.
// Violations that existed when the presets were switched on are recorded in eslint-suppressions.json: they don't
// fail `npm run lint`, but any new one does. Rewritten code sheds its entries; drop them with
// `npx eslint . --prune-suppressions`. Never add entries by hand.
export default defineConfig(
  { ignores: ['test-results/', 'playwright-report/'] },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // An arrow shorthand may return void (`() => window.scrollTo(0, 0)`), as in the fleet's other e2e suites.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // `for (const _ of [1, 2])`: a step done twice, as the repeat specs do.
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_$' }],
    },
  },
  eslintConfigPrettier,
);
