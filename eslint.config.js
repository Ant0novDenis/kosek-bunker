import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

const pureRestrictions = {
  patterns: [
    { group: ['node:*', 'fs', 'path', 'os', 'net', 'dgram', 'http', 'crypto', 'child_process'], message: 'core/shared не должны зависеть от Node.' },
    { group: ['electron', 'ws', 'react', 'react-dom', 'react-*', 'zustand', 'i18next'], message: 'core/shared — только чистая логика.' },
    { group: ['**/main/**', '**/server/**', '**/client/**', '**/preload/**'], message: 'core/shared не импортируют слои выше.' },
  ],
}

export default tseslint.config(
  { ignores: ['out/**', 'dist/**', 'release/**', 'coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/core/**/*.ts', 'src/shared/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', pureRestrictions] },
  },
  {
    files: ['src/client/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
)
