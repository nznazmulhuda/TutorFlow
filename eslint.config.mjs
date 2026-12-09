import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const tsFiles = [
  'apps/**/*.{ts,tsx}',
  'packages/**/*.ts',
  'tests/**/*.ts',
  'playwright*.config.ts',
];
const jsFiles = ['apps/**/*.cjs', 'eslint.config.mjs'];

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-profile-fixture/**',
      '**/.expo/**',
      '**/.turbo/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  { ...js.configs.recommended, files: jsFiles },
  { files: jsFiles, languageOptions: { globals: globals.node } },
  ...tseslint.configs.recommended.map((config) => ({ ...config, files: tsFiles })),
];
