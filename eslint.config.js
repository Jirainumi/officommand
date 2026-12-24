import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Keeps the module boundaries described in docs/ARCHITECTURE.md. */
const boundary = (folder, forbidden) => ({
  files: [`src/${folder}/**`],
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group: forbidden }] }] },
});
const browserOnly = ['react', 'react-dom', 'react-dom/*', 'three', 'three/**', '@react-three/*', 'zustand'];
const nodeOnly = ['node:*', 'ws', '**/service/**', '**/hook/**', '**/cli/**'];
const pages = ['**/office/**', '**/ui/**', '**/landing/**'];

export default defineConfig(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  boundary('core', [...browserOnly, ...nodeOnly, ...pages, '**/client/**', '**/i18n/**']),
  boundary('client', [...nodeOnly, ...pages]),
  boundary('i18n', [...nodeOnly, ...pages]),
  boundary('office', [...nodeOnly, '**/ui/**', '**/landing/**']),
  boundary('ui', [...nodeOnly, '**/landing/**', '**/office/**', '!**/office/OfficeView']),
  boundary('landing', [...nodeOnly, '**/office/**', '!**/office/OfficeView']),
  ...['service', 'hook', 'cli'].map((folder) =>
    boundary(folder, [...browserOnly, ...pages, '**/client/**']),
  ),
);
