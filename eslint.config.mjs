import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';

const config = [
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    ignores: [
      '.claude/**',
      'node_modules/**',
      '.next/**',
      'dist/**',
      'build/**',
      'coverage/**',
      'next-env.d.ts',
      'drizzle/**',
      'public/sw.js',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // Playwright fixtures call `use()`, which is not a React hook.
  { files: ['tests/e2e/**/*.ts'], rules: { 'react-hooks/rules-of-hooks': 'off' } },
  // Constitution VI / T011: no literal user-visible text in JSX. All text comes from the catalogue.
  {
    files: ['src/**/*.tsx'],
    rules: {
      'react/jsx-no-literals': [
        'error',
        {
          noStrings: true,
          ignoreProps: true,
          noAttributeStrings: false,
          // Punctuation and symbols that carry no language.
          allowedStrings: [
            '‹',
            '›',
            '⌫',
            '·',
            '•',
            '–',
            '—',
            '×',
            '−',
            '+',
            '/',
            ':',
            '%',
            '(',
            ')',
            ',',
            '.',
            '…',
          ],
        },
      ],
    },
  },
];

export default config;
