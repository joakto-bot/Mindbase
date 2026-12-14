// One fixed ESLint config for every benchmark result, so runs are comparable (the project's own config is ignored).
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const IGNORES = ['**/node_modules/**', '**/.mindbase/**', '**/memory/**', '**/research/**', '**/content/**', '**/_bench_acceptance/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/.bench-*/**', '**/*.min.js'];

export default [
  { ignores: IGNORES },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser, ...globals.node } },
    rules: { eqeqeq: ['error', 'smart'], complexity: ['warn', 15], 'no-unused-vars': ['error', { args: 'after-used', ignoreRestSiblings: true, caughtErrors: 'none' }] },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
  ...tseslint.configs.recommended.map((c) => ({ ...c, files: ['**/*.{ts,tsx,mts,cts}'] })),
  { files: ['**/*.{ts,tsx,mts,cts}'], languageOptions: { globals: { ...globals.browser, ...globals.node } }, rules: { eqeqeq: ['error', 'smart'], complexity: ['warn', 15] } },
];
